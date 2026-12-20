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
  ym(id,'init',app ? {
    webvisor:false,clickmap:false,trackLinks:false,sendTitle:false,
    url:location.href,referrer:'',params:{platform:location.search.slice(1)}
  } : {
    ssr:true,webvisor:true,trackHash:true,clickmap:true,ecommerce:'dataLayer',
    referrer:document.referrer,url:location.href,accurateTrackBounce:true,trackLinks:true
  });
})();
