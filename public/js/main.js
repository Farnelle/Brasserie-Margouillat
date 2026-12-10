(function () {
  // Menu plein écran
  var menu = document.getElementById('menu');
  var openBtn = document.getElementById('menu-open');
  var closeBtn = document.getElementById('menu-close');

  function setMenu(open) {
    if (!menu) return;
    menu.classList.toggle('open', open);
    menu.setAttribute('aria-hidden', String(!open));
    if (openBtn) openBtn.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('no-scroll', open);
    if (open && closeBtn) closeBtn.focus();
  }
  if (openBtn) openBtn.addEventListener('click', function () { setMenu(true); });
  if (closeBtn) closeBtn.addEventListener('click', function () { setMenu(false); });

  // Sous-menus (« Qui sommes-nous ? », « Plus ») : ouverture au clic ou au toucher,
  // fermeture en cliquant ailleurs ou avec Échap. Le survol à la souris est géré en CSS.
  var drops = document.querySelectorAll('.nav-drop');

  function setDrop(drop, open) {
    drop.classList.toggle('open', open);
    var toggle = drop.querySelector('.nav-drop-toggle');
    if (toggle) toggle.setAttribute('aria-expanded', String(open));
  }
  function closeDrops(except) {
    Array.prototype.forEach.call(drops, function (d) { if (d !== except) setDrop(d, false); });
  }
  Array.prototype.forEach.call(drops, function (drop) {
    var toggle = drop.querySelector('.nav-drop-toggle');
    if (!toggle) return;
    toggle.addEventListener('click', function () {
      closeDrops(drop);
      setDrop(drop, !drop.classList.contains('open'));
    });
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.nav-drop')) closeDrops(null);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var openDrop = document.querySelector('.nav-drop.open');
    if (openDrop) {
      closeDrops(null);
      openDrop.querySelector('.nav-drop-toggle').focus();
    } else if (menu && menu.classList.contains('open')) {
      setMenu(false);
      if (openBtn) openBtn.focus();
    }
  });

  // Barre de navigation : les onglets qui ne tiennent pas sur la ligne passent dans « Plus »,
  // et en dernier recours la barre bascule en menu burger.
  var header = document.querySelector('.site-header');
  var headerInner = header && header.querySelector('.header-inner');
  var nav = header && header.querySelector('.nav-desktop');
  var more = nav && nav.querySelector('.nav-more');
  var moreMenu = more && more.querySelector('.nav-drop-menu');
  var navLinks = nav ? Array.prototype.filter.call(nav.children, function (el) { return el.tagName === 'A'; }) : [];

  function overflows() { return headerInner.scrollWidth > headerInner.clientWidth + 1; }

  function fitNav() {
    if (!headerInner || !more) return;
    closeDrops(null);
    header.classList.remove('nav-compact');
    navLinks.forEach(function (a) { nav.insertBefore(a, more); });
    more.hidden = true;
    if (!overflows()) return;
    more.hidden = false;
    for (var i = navLinks.length - 1; i >= 0 && overflows(); i--) {
      moreMenu.insertBefore(navLinks[i], moreMenu.firstChild);
    }
    more.classList.toggle('active', !!moreMenu.querySelector('a.active'));
    if (overflows()) header.classList.add('nav-compact');
  }
  fitNav();
  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fitNav, 100);
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitNav);

  // Contrôle d'âge
  // La date de naissance est vérifiée par le serveur (POST /verification-age) ; ici, seulement du confort de saisie.
  var gate = document.getElementById('age-gate');
  if (gate) {
    document.body.classList.add('no-scroll');
    var form = document.getElementById('age-form');
    var day = form.elements.day;
    var month = form.elements.month;
    var year = form.elements.year;
    [day, year].forEach(function (input) {
      input.addEventListener('input', function () { input.value = input.value.replace(/\D/g, ''); });
    });
    // Jour saisi (2 chiffres) → mois ; mois choisi → année
    day.addEventListener('input', function () { if (day.value.length === 2) month.focus(); });
    month.addEventListener('change', function () { if (month.value) year.focus(); });
    day.focus();
  }
})();
