const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..');
const shared=path.join(root,'payments/v3-points/shared');fs.mkdirSync(shared,{recursive:true});
for (const name of ['points-payment.js','repository.js','point-packs.json'])
  fs.copyFileSync(path.join(root,'cloudfunctions/beautyV3',name),path.join(shared,name));
console.log('Payment integration shares current order, repository and pack contracts.');
