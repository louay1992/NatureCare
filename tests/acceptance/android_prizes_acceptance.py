"""Native prize receipts and store redemption, against the disposable Auth/Postgres stack only."""
import json
import time
from concurrent.futures import ThreadPoolExecutor
from uuid import UUID, uuid4
from android_monthly_acceptance import AndroidMonthlyAcceptance, require_local_stack

class AndroidPrizesAcceptance(AndroidMonthlyAcceptance):
    def view(self,action='view',campaign=None,position=None):
        return self.rpc(self.member_token,'marketer_monthly_activity_prizes',{'p_action':action,'p_campaign':campaign,'p_step':position})

    def restart(self):
        self.ui.adb('shell', 'am force-stop ' + self.ui.PKG)
        self.ui.launch()
        self.ui.find_home()

    def open_activity(self):
        # Plus remembers «قسائمي» after a product claim. The monthly entry belongs to «المتجر».
        # Select that section explicitly, then scroll back above the gallery to the real native entry.
        self.ui.open_store(scroll_gallery=False)
        for _ in range(7):
            entry=next((n for n in self.ui.nodes(self.ui.dump()) if (n.get('resource-id') or '').endswith('monthly-activity-entry') and self.ui.on_screen(n)),None)
            if entry is not None:
                x,y=self.ui.center(entry)
                self.ui.adb('shell','input tap %d %d' % (x,y))
                self.find_id('monthly-activity-heading')
                self.ui.find('قبول النشاط الشهري',exact=True)
                return
            self.ui.adb('shell','input swipe 95 600 95 1450 300',check=False)
            time.sleep(0.5)
        raise AssertionError('Monthly entry must be reachable from the store after returning from vouchers')

    def native_claim_race(self,campaign):
        # Allow the dialog to mount before locking the campaign. The tap remains
        # inside the lock and both requests still have to block on the same row.
        self.ui.find('استلمي جائزتك',exact=True)
        # The native tap and a second authenticated session contend on the SAME real PostgreSQL row.
        # Releasing it must produce one wallet/voucher award and the same receipt on both devices.
        with ThreadPoolExecutor(max_workers=1) as pool:
            with self.campaign_lock(campaign):
                self.ui.tap('استلمي جائزتك',exact=True)
                other=pool.submit(lambda:self.view('claim',campaign))
                end=time.time()+15
                waiting=0
                while time.time()<end:
                    waiting=int(self.ui.psql("select count(*) from pg_stat_activity where wait_event_type='Lock' and position('marketer_monthly_activity' in query)>0"))
                    if waiting>=2:break
                    time.sleep(0.1)
                assert waiting>=2,'Native claim and second session must both reach the database lock'
                assert not other.done(),'The competing transaction must still be waiting'
            receipt=other.result(timeout=30)['reward']
        self.ui.find('تم استلام الجائزة',exact=True)
        assert self.view('claim',campaign)['reward']==receipt
        return receipt

    def pick_place(self):
        province=self.ui.psql("select name from public.delivery_provinces where id='%s'" % str(UUID(self.fx['province'])))
        area=self.ui.psql("select name from public.delivery_areas where id='%s'" % str(UUID(self.fx['area'])))
        # A suggested address repeats its province as plain text. Select the
        # province TILE, so that caption cannot select the suggestion and close.
        self.ui.tap_clickable('اختاري المحافظة');self.ui.tap_clickable(province)
        self.ui.find('رجوع إلى المحافظات، '+province,exact=True)
        # A remembered area is first scrolled into place by the native virtual list.
        # Its text can be accessible while its radio button is still moving. Tap the
        # actual control only after repeated dumps agree on its final bounds.
        previous=None;stable=0;end=time.time()+20
        while time.time()<end:
            node=next((n for n in self.ui.nodes(self.ui.dump()) if n.get('class')=='android.widget.RadioButton' and n.get('content-desc')==area and n.get('clickable')=='true' and self.ui.on_screen(n)),None)
            bounds=node.get('bounds') if node is not None else None
            stable=stable+1 if bounds and bounds==previous else 0
            if stable>=3:
                x,y=self.ui.center(node);self.ui.adb('shell','input tap %d %d' % (x,y))
                self.ui.wait_gone('أين يصل الطلب؟')
                return
            previous=bounds;time.sleep(0.25)
        raise AssertionError('The native delivery-area control must settle before selection')

    def run(self):
        require_local_stack(self.ui.API, self.ui.DB_URL)
        assert self.ui.adb('shell','getprop','ro.kernel.qemu').strip() == '1'
        self.owner_token=self.strong_owner_session()
        self.member_token=self.ui.login(self.fx['phone']+'@sales.naturecare.local',self.fx['password'])
        email=self.ui.psql("select email from public.captains where id='%s'" % str(UUID(self.fx['captain'])))
        self.captain_token=self.ui.login(email,self.fx['password'])
        self.product=self.ui.psql("select i.product_id from public.order_items i join public.orders o on o.id=i.order_id join public.marketer_memberships m on m.id=o.membership_id where m.auth_user_id='%s' order by i.id limit 1" % str(UUID(self.fx['deviceUser'])))
        member=self.ui.psql("select id from public.marketer_memberships where auth_user_id='%s'" % str(UUID(self.fx['deviceUser'])))
        terms={'valid_days':30,'channels':['personal'],'product_id':self.product,'units':1,'provinces':[self.fx['province']]}
        receipts=[]
        mode=self.ui.PART
        try:
            variants=[('cash',500,{}),('product_delivery',1,terms),('invoice_percent',10,{'valid_days':30,'channels':['customer'],'max_invoice':10000000})]
            if mode=='prizes-products': variants=variants[:2]
            if mode=='prizes-coupons': variants=variants[2:]
            for kind,value,rule in variants:
                campaign=self.campaign('قبول النشاط الشهري',positions=1,reward={'reward_kind':kind,'reward_value':value,'reward_terms':rule})
                self.ui.start_recording('33-monthly-'+kind)
                self.restart();self.open_activity();self.ui.tap('ابدئي النشاط',exact=True)
                self.delivered_sale();self.ui.scroll_to('تحديث التقدّم');self.ui.tap('تحديث التقدّم',exact=True)
                self.ui.find('أحسنتِ، اكتملت المهمة',exact=True);self.ui.tap('اكتشفي جائزتكِ',exact=True)
                self.ui.wait_gone('أحسنتِ، اكتملت المهمة');self.ui.tap('اكشفي الجائزة',exact=True)
                receipt=self.native_claim_race(campaign);receipts.append(receipt)
                self.ui.shot('33-monthly-'+kind);self.ui.save_native_state('33-monthly-'+kind)
                if kind=='cash':
                    assert self.ui.psql("select count(*) from naturecare_private.ledger_entries where ref_id='%s' and kind='admin_reward' and amount=500" % str(UUID(receipt['id'])))=='1'
                elif kind=='product_delivery':
                    self.ui.start_recording('33-monthly-product-recipient')
                    self.ui.tap('العودة إلى مكافآتي',exact=True);self.ui.scroll_to('قسائمي');self.ui.tap('قسائمي',exact=True)
                    self.ui.scroll_to('اطلبي استلام الجائزة');self.ui.tap('اطلبي استلام الجائزة',exact=True)
                    self.ui.type_into('اسم المستلمة','Prize recipient');self.ui.type_into('رقم موبايل المستلمة','0933111111');self.ui.hide_keyboard()
                    self.pick_place()
                    self.ui.type_into('عنوان الاستلام','Acceptance prize address');self.ui.hide_keyboard()
                    self.ui.tap('تأكيد طلب الاستلام المجاني',exact=True);self.ui.wait_gone('استلام منتج الجائزة')
                    voucher=next(v for v in self.rpc(self.member_token,'marketer_reward_vouchers',{}) if v['id']==receipt['id'])
                    claim=str(UUID(voucher['claim_id']))
                    revision=int(self.ui.psql("select revision from naturecare_private.marketer_reward_fulfilment where claim_id='%s'" % claim))
                    self.rpc(self.captain_token,'club_reward_action',{'p_claim':claim,'p_revision':revision,'p_action':'deliver','p_captain':None,'p_note':''})
                    assert self.ui.psql("select stage from naturecare_private.marketer_reward_fulfilment where claim_id='%s'" % claim)=='fulfilled'
                    assert self.ui.psql("select count(*) from naturecare_private.reward_delivery_payments where claim_id='%s'" % claim)=='1'
                else:
                    self.use_coupon(receipt['id'])
                self.rpc(self.owner_token,'admin_monthly_activity_set_state',{'p_campaign':campaign,'p_state':'closed'})
                self.ui.stop_recording()
            if mode=='prizes-products':
                return {'native_cash_receipt':True,'native_parallel_claims_single_award':True,'native_product_recipient':True,'captain_delivery':'actual RPC and one funded fee','production_touched':False}
            # Only the disposable store is reduced to one offer so its native detail is deterministic.
            self.ui.psql('update public.marketer_rewards set active=false')
            offer=str(uuid4())
            self.ui.api('/rest/v1/marketer_rewards',{'id':offer,'name':'قسيمة قبول المتجر','kind':'voucher','points':100,'cash':0,'quantity':1,'active':True,'voucher_kind':'invoice_percent','voucher_value':10,'voucher_terms':{'valid_days':30,'channels':['customer'],'max_invoice':10000000}},self.owner_token)
            self.rpc(self.owner_token,'admin_club_adjust_points',{'p_marketer':member,'p_points':1000,'p_reason':'قبول متجر معزول','p_expires_at':None,'p_operation':str(uuid4())})
            self.ui.start_recording('33-store-redemption')
            self.restart();self.ui.open_store();self.ui.tap('عرض المكافأة',exact=True)
            self.ui.find('خصم نسبة من الفاتورة',exact=True);self.ui.tap('تأكيد الاستبدال',exact=True)
            self.ui.wait_gone('مكافأتكِ');self.ui.shot('33-store-pending')
            claim=self.ui.psql("select id from naturecare_private.marketer_reward_claims where reward_id='%s'" % offer)
            assert self.ui.psql("select count(*) from naturecare_private.reward_vouchers where store_claim_id='%s'" % str(UUID(claim)))=='0'
            self.rpc(self.owner_token,'admin_marketer_reward_decision',{'p_claim':claim,'p_accept':True,'p_note':'قبول معزول'})
            self.use_coupon(claim)
            # The voucher tab is above the gallery. Do not scroll past it to the last reward.
            self.restart();self.ui.open_store(scroll_gallery=False);self.ui.tap_clickable('قسائمي')
            self.ui.scroll_to('من متجر النقاط');self.ui.find('من متجر النقاط',exact=True);self.ui.shot('33-store-used');self.ui.save_native_state('33-store-used')
            return {'monthly_kinds':[r['kind'] for r in receipts],'native_parallel_claims_single_award':True,'native_store_redemption':True,'coupon_checkout':'native cart, selector, recipient, review and send; database verifies one order','production_touched':False}
        finally:
            self.ui.stop_recording()

    def use_coupon(self,voucher):
        # Drive the actual native cart and the coupon selector, never substitute a quote or submit RPC.
        self.ui.start_recording('33-coupon-checkout-'+str(UUID(voucher)))
        self.restart()
        self.ui.tap('إنشاء طلب جديد',exact=True)
        self.ui.open_all_products()
        name=self.ui.psql("select name from public.products where id='%s'" % str(UUID(self.product)))
        self.ui.tap(name,exact=True)
        self.ui.scroll_to('ربحك لكل قطعة')
        self.ui.type_into('ربحك لكل قطعة (ل.س)','2');self.ui.hide_keyboard()
        self.ui.scroll_to('أضيفي إلى السلة');self.ui.tap('أضيفي إلى السلة',exact=True)
        self.ui.scroll_to('عرض السلة');self.ui.tap('عرض السلة',exact=True)
        self.ui.tap('الخروج دون حفظ',exact=True)
        self.ui.tap('إتمام الطلب',exact=True)
        self.ui.tap('استخدام قسيمة جائزة',exact=True)
        self.ui.scroll_to('اختيار هذه القسيمة');self.ui.tap('اختيار هذه القسيمة',exact=True)
        self.ui.type_into('اسم الزبون','Prize Coupon Customer')
        self.sale_number+=1
        self.ui.type_into('رقم موبايل الزبون','09331112%02d' % self.sale_number);self.ui.hide_keyboard()
        self.ui.scroll_to('التالي');self.ui.tap('التالي',exact=True)
        self.pick_place()
        self.ui.type_into('العنوان التفصيلي','Acceptance Coupon Address');self.ui.hide_keyboard()
        self.ui.scroll_to('مراجعة السعر وأجرة التوصيل');self.ui.tap('مراجعة السعر وأجرة التوصيل')
        self.ui.find('المطلوب من الزبون',timeout=30)
        self.ui.shot('33-coupon-review-'+str(UUID(voucher)))
        self.ui.scroll_to('تأكيد وإرسال الطلب');self.ui.tap('تأكيد وإرسال الطلب',exact=True)
        end=time.time()+40
        while time.time()<end:
            row=next(v for v in self.rpc(self.member_token,'marketer_reward_vouchers',{}) if v['id']==voucher)
            if row['state']=='used':break
            time.sleep(1)
        assert row['state']=='used','The coupon must be consumed by the native checkout'
        assert self.ui.psql("select count(*) from public.orders where reward_voucher->>'id'='%s'" % str(UUID(voucher)))=='1'
        self.ui.stop_recording()
