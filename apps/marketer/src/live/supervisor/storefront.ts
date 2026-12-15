/** The build never grants access. A live assignment with at least one actual team
 * is required independently of the seller's marketing membership. */
type Assignment = { state: string; teams?: readonly { id: string }[] };
export function activeSupervisor(profile: { role?: string; supervision?: Assignment } | undefined) {
  return profile?.role === "supervisor" && profile.supervision?.state === "active"
    && !!profile.supervision.teams?.some((team) => !!team.id);
}

export function sellerWorkspace(variant: boolean, profile: {
  role: string; membership?: string | null; must_change_password?: boolean; supervision?: Assignment;
}) {
  if (profile.must_change_password) return false;
  return variant ? activeSupervisor(profile) : profile.role === "marketer" && profile.membership === "approved";
}

export function saleRpc(isSupervisor: boolean, options: boolean) {
  if (isSupervisor) return { quote: "supervisor_quote_sale", submit: "supervisor_submit_sale" };
  return options ? { quote: "commerce_quote_order_v2", submit: "commerce_submit_order_v2" }
    : { quote: "commerce_quote_order", submit: "commerce_submit_order" };
}
