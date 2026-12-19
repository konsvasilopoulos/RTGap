const fs=require('fs'), path=require('path');
const src=fs.existsSync(path.join(__dirname,'web/engine.js'))?'./web/':'../../web/';
const R=require(src+'engine.js');
R.setSites(require(src+'sites.json'));
if(R.VERSION!=='1.19.0')throw new Error('Expected RTGap 1.19.0');
module.exports=R;
