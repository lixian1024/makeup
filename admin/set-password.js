'use strict';
const fs=require('node:fs'),path=require('node:path'),readline=require('node:readline');
const {hashPassword}=require('./password');
async function hidden(prompt){
 if(!process.stdin.isTTY)throw Error('请在交互式终端设置密码，不能通过命令参数传递密码');
 process.stdout.write(prompt);readline.emitKeypressEvents(process.stdin);process.stdin.setRawMode(true);process.stdin.resume();
 return new Promise((resolve,reject)=>{let value='';const clean=()=>{process.stdin.removeListener('keypress',key);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');};const key=(text,k={})=>{if(k.ctrl&&k.name==='c'){clean();reject(Error('已取消'));}else if(k.name==='return'){clean();resolve(value);}else if(k.name==='backspace'){value=Array.from(value).slice(0,-1).join('');}else if(text&&!k.ctrl&&!k.meta&&value.length<128){value+=text;}};process.stdin.on('keypress',key);});
}
async function main(){
 const args=process.argv.slice(2),arg=name=>{const n=args.indexOf(name);return n<0?undefined:args[n+1];};
 const username=arg('--username');if(!/^[A-Za-z0-9][A-Za-z0-9_.@-]{2,63}$/.test(username||''))throw Error('请指定 --username，使用 3—64 个字母、数字或 _.@-');
 const file=path.resolve(arg('--file')||'.env.admin');if(fs.existsSync(file))throw Error('目标配置已存在，请先备份，再指定新的 --file；不会覆盖已有凭据');
 const first=await hidden('管理员密码（输入不显示）：'),second=await hidden('再次输入密码：');if(first!==second)throw Error('两次密码不一致');
 const hash=await hashPassword(first);fs.writeFileSync(file,`ADMIN_USERNAME=${username}\nADMIN_PASSWORD_HASH='${hash}'\n`,{mode:0o600,flag:'wx'});
 console.log('管理员配置已保存到 '+file+'；请按部署文档补齐环境和域名配置。');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={hidden};
