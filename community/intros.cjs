const { createHash } = require('node:crypto');

function introRoutes(db) {
  db.exec('CREATE TABLE IF NOT EXISTS intros (episode TEXT, voter TEXT, start INTEGER, end INTEGER, PRIMARY KEY (episode,voter)) STRICT');
  const vote = db.prepare('INSERT OR REPLACE INTO intros VALUES (?,?,?,?)');
  const votes = db.prepare('SELECT start,end FROM intros WHERE episode=? ORDER BY start,end LIMIT 1000');
  return async function handle(request,response,send) {
    const key = /^\/v1\/intros\/((?:kp-\d{1,12}|imdb-tt\d{7,10}|series-\d{1,12})\/[1-9]\d{0,3}\/[1-9]\d{0,4})$/.exec(request.url)?.[1];
    if (!key) return false;
    response.setHeader('Access-Control-Allow-Origin','https://delorean-bot.github.io');
    if (request.method === 'OPTIONS') {
      response.writeHead(204,{'Access-Control-Allow-Methods':'GET, PUT','Access-Control-Allow-Headers':'Content-Type'}); response.end();
    } else if (request.method === 'GET') {
      const rows = votes.all(key);
      let best = [];
      for (const row of rows) {
        const cluster = rows.filter(v=>Math.abs(v.start-row.start)<=3 && Math.abs(v.end-row.end)<=3);
        if (cluster.length>best.length) best=cluster;
      }
      const median = field => best.map(v=>v[field]).sort((a,b)=>a-b)[Math.floor(best.length/2)];
      send(200,{segment:best.length>=3 && best.length>rows.length/2 ? [median('start'),median('end')] : null});
    } else if (request.method === 'PUT') {
      let length=0, chunks=[];
      for await (const chunk of request) {
        length+=chunk.length;
        if(length>512){send(413,{});return true}
        chunks.push(chunk);
      }
      let data;
      try {data=JSON.parse(Buffer.concat(chunks).toString())} catch {}
      const pair=data?.segment;
      if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(data?.token) || !Array.isArray(pair) || pair.length!==2 ||
        !pair.every(Number.isInteger) || pair[0]<0 || pair[0]>600 || pair[1]-pair[0]<12 || pair[1]-pair[0]>180) send(400,{});
      else {vote.run(key,createHash('sha256').update(data.token).digest('hex'),...pair);send(200,{ok:true})}
    } else send(405,{});
    return true;
  }
}
module.exports = {introRoutes};
