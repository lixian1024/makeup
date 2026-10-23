const cloudService = require("./cloud");

const SESSION_KEY = "userSession";
const GUEST_KEY = "guestMode";
let sessionRevision = 0;
function validUser(user) {
  return Boolean(user && (user.openid || user._id) && user.status === "active" && user.phoneVerified === true);
}

function setSession(user) {
  if (user) wx.setStorageSync(SESSION_KEY, { authenticated: true, user });
  else wx.removeStorageSync(SESSION_KEY);
}

function isLoggedIn() {
  const session = wx.getStorageSync(SESSION_KEY);
  return Boolean(session && session.authenticated && validUser(session.user));
}

function currentUser() {
  const session = wx.getStorageSync(SESSION_KEY);
  return session && session.user ? session.user : null;
}

function captureInvite(code) {
  if (!isLoggedIn() && typeof code === 'string' && /^[a-f0-9]{24}$/.test(code) && !wx.getStorageSync('beautyInviteCode'))
    wx.setStorageSync('beautyInviteCode', code);
}

function restoreSession() {
  if (wx.getStorageSync(GUEST_KEY)) return Promise.resolve({ authenticated: false, user: null });
  const revision = sessionRevision;
  return cloudService.call("session").then((session) => {
    if (revision !== sessionRevision) return {authenticated:isLoggedIn(), user:currentUser()};
    const authenticated=Boolean(session.authenticated && validUser(session.user));
    setSession(authenticated ? session.user : null);
    return {authenticated,user:authenticated ? session.user : null};
  }).catch(() => {
    if (revision !== sessionRevision) return {authenticated:isLoggedIn(), user:currentUser()};
    setSession(null);
    return { authenticated: false, user: null };
  });
}

function login(phoneCode) {
  if (typeof phoneCode !== 'string' || !phoneCode.trim()) return Promise.reject(new Error('请先授权微信手机号'));
  const revision = ++sessionRevision;
  const inviteCode = wx.getStorageSync('beautyInviteCode');
  return cloudService.call("login", { phoneCode,agreed:true, ...(inviteCode ? {inviteCode} : {}) }).then((data) => {
    if (!validUser(data && data.user)) throw new Error("微信登录失败，账户不可用");
    if (revision !== sessionRevision) return null;
    wx.removeStorageSync(GUEST_KEY);
    setSession(data.user);
    wx.removeStorageSync('beautyInviteCode');
    return data.user;
  });
}

function browseAsGuest() {
  sessionRevision++;
  setSession(null);
  wx.setStorageSync(GUEST_KEY, true);
}
function updateNickname(nickname, ownerId, expectedRevision) {
  const user=currentUser();
  if(expectedRevision !== undefined && expectedRevision !== sessionRevision) return false;
  if(!isLoggedIn() || !ownerId || (user.openid || user._id) !== ownerId || typeof nickname !== 'string' || !nickname.trim()) return false;
  const value=nickname.trim().slice(0,24);
  if(value !== user.nickname) {sessionRevision++;setSession({...user,nickname:value});}
  return true;
}

function requireLogin() {
  if (isLoggedIn()) return Promise.resolve(true);
  wx.reLaunch({ url: "/pages/auth/auth" });
  return Promise.resolve(false);
}

module.exports = {
  captureInvite,
  browseAsGuest,
  currentUser,
  isLoggedIn,
  login,
  logout: browseAsGuest,
  requireLogin,
  restoreSession,
  updateNickname,
  getSessionRevision:()=>sessionRevision
};
