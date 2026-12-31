// Offline module for the future authenticated backend. No public route, no access
// to legacy community votes. The caller supplies the verified account, never a body field.
function createLearningStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS recommendation_feedback (
      viewer TEXT NOT NULL, kind TEXT NOT NULL, title INTEGER NOT NULL,
      season INTEGER NOT NULL, value INTEGER NOT NULL,
      PRIMARY KEY(viewer, title, kind, season)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS feedback_title ON recommendation_feedback(title,viewer);
    CREATE VIEW IF NOT EXISTS title_preference AS
      SELECT viewer, title, CASE
        WHEN min(CASE WHEN kind='opinion' THEN value END)=-2 THEN -1.0
        ELSE coalesce(
          max(CASE WHEN kind='title' THEN (value-5.5)/4.5 END),
          max(CASE WHEN kind='opinion' THEN value END),
          avg(CASE WHEN kind='season' THEN (value-5.5)/4.5 END),
          max(CASE WHEN kind='similar' THEN value*0.7 END)
        ) END AS weight
      FROM recommendation_feedback GROUP BY viewer,title;
  `)
  const put=db.prepare('INSERT OR REPLACE INTO recommendation_feedback VALUES(?,?,?,?,?)')
  const drop=db.prepare('DELETE FROM recommendation_feedback WHERE viewer=? AND kind=? AND title=? AND season=?')
  const remove=db.prepare('DELETE FROM recommendation_feedback WHERE viewer=?')
  const neighbors=db.prepare(`
    WITH mine AS (SELECT title,weight FROM title_preference WHERE viewer=?),
    peers AS (
      SELECT p.viewer, sum(p.weight*m.weight)/(3+count(*)) AS similarity
      FROM title_preference p JOIN mine m USING(title)
      WHERE p.viewer<>? GROUP BY p.viewer
      HAVING sum(m.weight>0.25 AND p.weight>0.25)>=1 AND similarity>0
      ORDER BY similarity DESC,p.viewer LIMIT 200
    )
    SELECT p.title AS id,round(sum(p.weight*f.similarity)/(2+sum(f.similarity)),3) AS affinity
    FROM peers f JOIN title_preference p USING(viewer)
    WHERE p.title NOT IN (SELECT title FROM mine)
    GROUP BY p.title HAVING count(*)>=5
    ORDER BY affinity DESC,p.title LIMIT 200
  `)
  function account(id){
    if(typeof id!=='string'||!id.trim())throw Error('Missing account')
    return id
  }
  return {
    apply(viewer,patch) {
      account(viewer)
      if(!patch||Array.isArray(patch)||typeof patch!=='object'||Object.keys(patch).length>32000)throw Error('Invalid batch')
      db.exec('BEGIN IMMEDIATE')
      try{
        for(const [key,value] of Object.entries(patch)){
          const parsed=/^(title|opinion|similar|season)\/([1-9]\d{0,11})(?:\/([1-9]\d{0,4}))?$/.exec(key)
          if(!parsed||(parsed[1]==='season')!==Boolean(parsed[3]))throw Error('Invalid field')
          const [,kind,title,season='0']=parsed
          const args=[viewer,kind,Number(title),Number(season)]
          if(value===null){drop.run(...args);continue}
          const valid=kind==='similar'?[1,-1].includes(value):kind==='opinion'?[1,-1,-2].includes(value):
            Number.isInteger(value)&&value>=1&&value<=10
          if(!valid)throw Error('Invalid rating')
          put.run(...args,value)
        }
        db.exec('COMMIT')
        return true
      }catch(e){db.exec('ROLLBACK');throw e}
    },
    forget(viewer){remove.run(account(viewer))},
    related(viewer){return neighbors.all(account(viewer),viewer)}
  }
}
module.exports={createLearningStore}
