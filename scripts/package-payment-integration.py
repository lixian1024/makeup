"""Build the already verified xmzz integration code without exporting cloud credentials."""
from pathlib import Path
import hashlib,json,subprocess,zipfile
root=Path(__file__).resolve().parents[1]
subprocess.run(['node',str(root/'scripts/sync-payment-integration.js')],check=True,cwd=root)
source=root/'payments'
target=root/'output/payment-integration-20261021'
target.mkdir(parents=True,exist_ok=True)
archive=target/'xmzz-jolg0y85-demo-scfweb.zip'
files=[]
for path in source.rglob('*'):
    rel=path.relative_to(source)
    if not path.is_file(): continue
    if rel.parts[0] in {'tests','__MACOSX','.vscode','.git'}: continue
    if path.name in {'.DS_Store','README.md','Dockerfile'}: continue
    if path.name.startswith('.env') or path.suffix in {'.log','.bak'}: continue
    if rel.parts[0]!='node_modules' and path.suffix in {'.pem','.p12','.key'}:
        raise SystemExit('Credential file must not be packaged: '+str(rel))
    if '.bin' in rel.parts: continue
    files.append((path,rel.as_posix()))
required={'index.js','scf_bootstrap','v3-points/service.js','v3-points/shared/points-payment.js','node_modules/wx-server-sdk/package.json'}
if not required.issubset({name for _,name in files}): raise SystemExit('Payment runtime package incomplete')
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as bundle:
    for path,name in sorted(files): bundle.write(path,name)
with zipfile.ZipFile(archive) as bundle:
    if bundle.testzip() is not None: raise SystemExit('ZIP validation failed')
manifest={'functionName':'xmzz-jolg0y85-demo-scfweb','envId':'cloud1-4g75ul4l969bdf97','integrationId':'xmzz-jolg0y85',
          'paymentEnabledByDefault':False,'defaultPack':{'points':100,'amountFen':1000},'files':len(files),
          'zipBytes':archive.stat().st_size,'sha256':hashlib.sha256(archive.read_bytes()).hexdigest(),
          'cloudCredentialValuesIncluded':False}
(target/'package-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'archive':str(archive),'files':len(files),'sizeMiB':round(archive.stat().st_size/1024/1024,2),'sha256':manifest['sha256']}))
