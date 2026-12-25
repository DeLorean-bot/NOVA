(() => {
  const id = 115221735;
  const app = location.pathname.endsWith('/audience.html');
  if (app && !['?android','?windows'].includes(location.search)) return;
  if (window.ym) return;
  const ym = window.ym = function () { (ym.a ||= []).push(arguments) };
  ym.l = Date.now();
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://mc.webvisor.org/metrika/tag_ww.js?id=115221735';
  document.head.append(script);
  if (app) {
    const platform = location.search.slice(1);
    const expectedOrigin = platform === 'android' ? 'https://appassets.androidplatform.net' : 'null';
    let identified = false;
    window.addEventListener('message', event => {
      if (event.origin !== expectedOrigin || event.source !== parent || parent === window) return;
      if (identified) {
        const goal = event.data?.goal;
        if (event.data?.type === 'nova:goal' && ['watch_start','watch_complete','rate','login','register'].includes(goal)) {
          ym(id,'reachGoal',goal,{platform});
        }
        return;
      }
      if (event.data?.type !== 'nova:audience') return;
      const user = event.data.id;
      if (typeof user === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(user)) {
        identified = true;
        window.ym(id,'setUserID',user);
        window.ym(id,'userParams',{platform});
        window.ym(id,'params',{platform, audience:event.data.returning ? 'returning' : 'new'});
      }
    });
  }
  ym(id,'init',app ? {
    webvisor:false,clickmap:false,trackLinks:false,sendTitle:false,
    url:location.href,referrer:'',params:{platform:location.search.slice(1)}
  } : {
    ssr:true,webvisor:true,trackHash:true,clickmap:true,ecommerce:'dataLayer',
    referrer:document.referrer,url:location.href,accurateTrackBounce:true,trackLinks:true
  });
})();
