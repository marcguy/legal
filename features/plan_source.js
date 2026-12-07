const fs=require('node:fs');
module.exports=function(){
    let source=fs.readFileSync('features/server/install.js','utf8');
    source=source.replace('/* COUNSEL_SCHEMA */',fs.readFileSync('features/server/counsel-schema.js','utf8'));
    source=source.replace('/* COUNSEL_RULES */',fs.readFileSync('features/server/counsel-rules.js','utf8'));
    source=source.replace("'__LEGAL_SERVICE_SOURCE__'",JSON.stringify(fs.readFileSync('features/server/LegalPractice.js','utf8')));
    return source.replace("'__LEGAL_COUNSEL_SOURCE__'",JSON.stringify(fs.readFileSync('features/server/LegalCounsel.js','utf8')));
};
