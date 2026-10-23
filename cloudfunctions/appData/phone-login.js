// Exchange a one-use WeChat component code; never accept a client phone number.
async function verifiedPhone(cloud, code, openid, appid) {
  if (typeof code !== 'string' || !code.trim() || code.length > 512)
    throw new Error('请先授权微信手机号');
  if (!appid) throw new Error('无法验证小程序身份，请重新进入');
  let result;
  try {
    result = await cloud.openapi({convertCase:false}).phonenumber.getPhoneNumber({code,openid});
  } catch (error) {
    const n=Number(error.errCode || error.errcode);
    if ([40029,40163].includes(n)) throw new Error('手机号授权已失效，请重新点击登录');
    if ([48001,48002,40125].includes(n)) throw new Error('小程序手机号授权服务尚未开通，请联系管理员');
    throw new Error('微信手机号验证暂不可用，请稍后重新授权');
  }
  const info=result?.phone_info || result?.phoneInfo;
  const number=info?.purePhoneNumber, country=String(info?.countryCode || '');
  if ((result?.errcode || result?.errCode) || !/^[0-9]{5,15}$/.test(number || '') ||
      !/^[0-9]{1,4}$/.test(country) || info?.watermark?.appid !== appid)
    throw new Error('微信手机号验证失败，请重新授权');
  return {phoneNumber:number,phoneCountryCode:country,phoneVerified:true,
    phoneMasked:number.slice(0,3)+'****'+number.slice(-4)};
}
function nicknameFor(user) {
  const name=typeof user?.nickname === 'string' ? user.nickname.trim().slice(0,24) : '';
  return !name || (user?.nicknameCustomized !== true && (name === '微信用户' || name.toLowerCase() === 'hello')) ? '小美' : name;
}
function publicUser(user) {
  if (!user) return null;
  return {...Object.fromEntries(['_id','openid','status','phoneVerified','phoneMasked','membership']
    .filter(k=>user[k]!==undefined).map(k=>[k,user[k]])),nickname:nicknameFor(user)};
}
module.exports={verifiedPhone,publicUser,nicknameFor};
