// Shared checkout behavior for points details and order management.
// Refresh the host page only after the server confirms the payment result.
function pointPurchaseMethods(beauty, auth, wx) {
  return {
  paymentStorageKey() {
    const u = auth.currentUser();
    return "beautyPointPayment:" + (u && (u.openid || u._id) || "guest");
  },
  pendingPayment() {
    return wx.getStorageSync(this.paymentStorageKey()) || {};
  },
  async buyPoints(e) {
    if (this.data.paying || !this.data.settings.paymentEnabled || !beauty.ensureLogin()) return;
    const packId = e.currentTarget.dataset.id;
    if (!this.data.settings.packs.some(p => p.id === packId) && this.pendingPayment().packId !== packId) return;
    const key = this.paymentStorageKey();
    let pending = this.pendingPayment();
    // Retain the same request after any uncertain network result. Changing packs
    // requires the previous order to be settled or closed first.
    if (pending.packId && pending.packId !== packId) {
      this.setData({paymentNotice:"请先查询或关闭上一笔订单，再购买其他积分包。",pendingOrderNo:pending.orderNo || ""});
      return;
    }
    if (!pending.requestId) pending = {packId,requestId:"points-"+Date.now()+"-"+Math.random().toString(16).slice(2)};
    wx.setStorageSync(key,pending);
    this.setData({paying:true,paymentNotice:"",hasPendingPayment:true});
    try {
      const order = await beauty.call("purchase",{packId,requestId:pending.requestId});
      pending.orderNo = order.orderNo;
      wx.setStorageSync(key,pending);
      this.setData({pendingOrderNo:order.orderNo});
      let cancelled = false;
      if (order.status === "paying") {
        try {
          await new Promise((resolve,reject) => wx.requestPayment({...order.payment,success:resolve,fail:reject}));
        } catch (error) {
          if (!/cancel/i.test(error.errMsg || error.message || "")) throw error;
          cancelled = true;
        }
      }
      await this.confirmPayment(order.orderNo,key,cancelled);
    } catch (error) {
      this.setData({paymentNotice:"支付结果尚未确认，请查询订单；重试会复用同一笔订单。"});
      beauty.showError(error);
    } finally {
      this.setData({paying:false});
    }
  },
  async confirmPayment(orderNo,key,cancelled = false) {
    const order = await beauty.call("getOrder",{orderNo});
    if (order.status === "paid" || order.status === "closed") {
      const pending = wx.getStorageSync(key);
      if (pending && pending.orderNo === orderNo) wx.removeStorageSync(key);
      this.setData({pendingOrderNo:"",hasPendingPayment:false,paymentNotice:order.status === "paid" ? "积分已到账" : "订单已关闭，可以重新购买。"});
      await this.load();
    } else {
      this.setData({pendingOrderNo:orderNo,paymentNotice:cancelled ? "已取消支付，订单未完成，可继续支付或查询订单。" : "正在等待微信确认，请稍后点击查询到账状态。"});
    }
  },
  resumePayment() {
    const pending = this.pendingPayment();
    if (pending.packId) return this.buyPoints({currentTarget:{dataset:{id:pending.packId}}});
  },
  async closePayment(e) {
    if (this.data.paying || !beauty.ensureLogin()) return;
    const orderNo = e?.currentTarget?.dataset?.orderNo || this.pendingPayment().orderNo;
    if (!orderNo) {
      // We persist orderNo before ever calling wx.requestPayment. If it is absent,
      // no native checkout was opened; dropping this local request cannot hide a charge.
      wx.removeStorageSync(this.paymentStorageKey());
      this.setData({hasPendingPayment:false,pendingOrderNo:"",paymentNotice:"已取消未发起支付的请求，可重新选择积分包。"});
      return;
    }
    this.setData({paying:true});
    try {
      await beauty.call("closeOrder",{orderNo});
      await this.confirmPayment(orderNo,this.paymentStorageKey());
    } catch (error) {beauty.showError(error);}
    finally {this.setData({paying:false});}
  },
  async refreshPayment(e) {
    if (this.data.paying || !beauty.ensureLogin()) return;
    const orderNo = e?.currentTarget?.dataset?.orderNo || this.pendingPayment().orderNo;
    if (!orderNo) {
      this.setData({paymentNotice:"请点击原积分包重试，系统会查询同一笔订单。"});
      return;
    }
    this.setData({paying:true});
    try {await this.confirmPayment(orderNo,this.paymentStorageKey());}
    catch (error) {beauty.showError(error);}
    finally {this.setData({paying:false});}
  },
  };
}
module.exports = {pointPurchaseMethods};
