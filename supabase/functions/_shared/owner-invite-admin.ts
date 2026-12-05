import { corsHeaders } from "./admin-set-password.ts";
import { adminSetupOrigin, businessRequestOrigin } from "./app-origins.ts";

const dashboardPermissions = new Set(["ads_operations", "ads_finance"]);

/** Hosted Auth owns email delivery and passwords. This endpoint never returns a verification link or a token. */
export function createOwnerInviteHandler({ allowedOrigin, service, publicAuth, userClient }: { allowedOrigin: string; service: any; publicAuth: any; userClient: (jwt: string) => any }) {
  return async (req: Request): Promise<Response> => {
    const origin = businessRequestOrigin(req.headers.get("origin"), allowedOrigin);
    const headers = { ...corsHeaders(origin || allowedOrigin), "Content-Type": "application/json" };
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
    if (!origin) return json({ error: "forbidden origin" }, 403);
    if (req.method === "OPTIONS") return new Response(null, { headers });
    if (req.method !== "POST") return json({ error: "method" }, 405);
    try {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token) return json({ error: "سجّل دخولك إلى لوحة المالك" }, 401);
      const { data: identity, error: authError } = await service.auth.getUser(token);
      if (authError || !identity?.user?.id) return json({ error: "تعذّر التحقق من الجلسة" }, 401);
      const { data: owner, error: ownerError } = await service.from("subscription_owners").select("active").eq("user_id", identity.user.id).eq("active", true).maybeSingle();
      if (ownerError) return json({ error: "تعذّر التحقق من صلاحية المالك" }, 503);
      if (!owner) return json({ error: "إضافة المشتركين لمالك النظام فقط" }, 403);
      const { data: strong, error: strongError } = await userClient(token).rpc("owner_has_strong_session");
      if (strongError) return json({ error: "تعذّر التحقق من أمان جلسة المالك" }, 503);
      if (strong !== true) return json({ error: "أكمل التحقق بخطوتين من حساب المالك", code: "OWNER_MFA_REQUIRED" }, 403);
      const raw = await req.text();
      if (raw.length > 4096) return json({ error: "الطلب طويل جدًا" }, 400);
      let body: any;
      try { body = JSON.parse(raw); } catch { return json({ error: "طلب غير صالح" }, 400); }
      // The separate field makes a scoped request fail validation on older deployments.
      const consoleInvite = body?.console_email !== undefined || body?.mode !== undefined;
      const scoped = !consoleInvite && (body?.scoped_email !== undefined || body?.permissions !== undefined);
      if (consoleInvite && (body?.email !== undefined || body?.scoped_email !== undefined)) {
        return json({ error: "صيغة دعوة لوحة الإدارة غير صالحة" }, 400);
      }
      if (scoped && body?.email !== undefined) return json({ error: "صيغة دعوة لوحة الإدارة غير صالحة" }, 400);
      const emailInput = consoleInvite ? body?.console_email : scoped ? body?.scoped_email : body?.email;
      const email = typeof emailInput === "string" ? emailInput.trim().toLowerCase() : "";
      const name = typeof body?.name === "string" ? body.name.trim() : "";
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || name.length > 100) return json({ error: "أدخل بريدًا صحيحًا واسمًا لا يتجاوز 100 حرف" }, 400);
      const permissions = body?.permissions;
      if (consoleInvite && (!Array.isArray(permissions) ||
        !["full", "custom"].includes(body.mode) ||
        (body.mode === "full" ? permissions.length !== 0 : permissions.length === 0) ||
        permissions.some((permission: unknown) => typeof permission !== "string") ||
        new Set(permissions).size !== permissions.length)) {
        return json({ error: "اختر مستوى وصول صالحاً وقائمة واحدة على الأقل للصلاحيات المخصّصة" }, 400);
      }
      if (scoped && (
        !Array.isArray(permissions) || permissions.length < 1 || permissions.length > dashboardPermissions.size
        || permissions.some(permission => !dashboardPermissions.has(permission))
        || new Set(permissions).size !== permissions.length
      )) return json({ error: "اختر صلاحية واحدة أو أكثر من صلاحيات الإعلانات المتاحة" }, 400);
      const invite = { p_owner: identity.user.id, p_email: email, p_name: name || null };
      const { data: reservation, error: reservationError } = consoleInvite
        ? await service.rpc("reserve_console_admin_invite", { ...invite, p_mode: body.mode, p_permissions: permissions })
        : scoped
        ? await service.rpc("reserve_scoped_subscription_admin_invite", { ...invite, p_permissions: permissions })
        : await service.rpc("reserve_subscription_admin_invite", invite);
      if (reservationError) {
        if ((scoped || consoleInvite) && ["PT400", "PT403", "PT409"].includes(reservationError.code)) {
          return json({ error: reservationError.message }, Number(reservationError.code.slice(2)));
        }
        if (/انتظر دقيقة/.test(reservationError.message || "")) return json({ error: "انتظر دقيقة قبل إعادة إرسال الدعوة" }, 429);
        if (/حساب المالك|حساب كابتن|بريدًا إلكترونيًا|الاسم طويل/.test(reservationError.message || "")) return json({ error: reservationError.message }, 400);
        return json({ error: "تعذّر تجهيز الدعوة. حدّث الصفحة وحاول مجددًا" }, 503);
      }
      if ((scoped || consoleInvite) && (!Array.isArray(reservation?.permissions) || reservation.permissions.length !== permissions.length
        || permissions.some((permission: string) => !reservation.permissions.includes(permission)))) {
        return json({ error: "تعذّر تأكيد صلاحيات الدعوة" }, 503);
      }
      if (consoleInvite && reservation.mode !== body.mode) return json({ error: "تعذّر تأكيد مستوى وصول الدعوة" }, 503);
      const options = { redirectTo: adminSetupOrigin(origin) + "/account-setup.html" };
      let sent: any;
      try {
        sent = reservation.existing_user
          ? await publicAuth.resetPasswordForEmail(email, options)
          : await service.auth.admin.inviteUserByEmail(email, options);
        // Another request could have registered this email between the reservation and Auth call.
        if (sent.error && ["email_exists", "user_already_exists"].includes(sent.error.code)) sent = await publicAuth.resetPasswordForEmail(email, options);
      } catch { sent = { error: true }; }
      const { data: recorded, error: recordError } = await service.rpc("finish_subscription_admin_invite", {
        p_email: email, p_token: reservation.send_token, p_success: !sent.error,
        p_auth_user_id: sent.data?.user?.id || reservation.auth_user_id || null,
      });
      if (sent.error) return json({ error: "تعذّر إرسال رسالة التفعيل. تحقق من إعدادات بريد الإرسال ثم أعد المحاولة" }, 502);
      if (recordError || recorded !== true) return json({ error: "أُرسل طلب البريد لكن تعذّر تأكيد تسجيل الدعوة. حدّث البيانات قبل المحاولة مجددًا" }, 503);
      if (consoleInvite) return json({ ok: true, email, permissions: reservation.permissions, mode: reservation.mode });
      return json(scoped ? { ok: true, email, permissions: reservation.permissions } : { ok: true, email });
    } catch {
      return json({ error: "تعذّر إكمال طلب الدعوة. حدّث البيانات وحاول مجددًا" }, 503);
    }
  };
}
