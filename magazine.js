export function createMagazineViewer(dialog, getLanguage, onVisibilityChange) {
  const book = dialog.querySelector('.magazine-book');
  const viewport = dialog.querySelector('.magazine-book-viewport');
  const leftPage = dialog.querySelector('.magazine-page-left');
  const rightPage = dialog.querySelector('.magazine-page-right');
  const previous = dialog.querySelector('.magazine-previous');
  const next = dialog.querySelector('.magazine-next');
  const count = dialog.querySelector('.magazine-count');
  const status = dialog.querySelector('.magazine-status');
  const zoom = dialog.querySelector('.magazine-zoom');
  const mobile = window.matchMedia('(max-width: 640px)');
  const pageCount = 12;
  const loadedPages = new Map();
  let index = 0;
  let singlePage = mobile.matches;
  let busy = false;
  let generation = 0;
  let turningSheet = null;
  let turnAnimation = null;

  const pagePath = (page) => `./assets/magazine/page-${String(page).padStart(2, '0')}.webp`;
  const words = (de, en) => getLanguage() === 'en' ? en : de;
  const spreadCount = () => singlePage ? pageCount : pageCount / 2 + 1;
  const pagesAt = (position) => {
    if (singlePage) return [null, position + 1];
    if (position === 0) return [null, 1];
    if (position === pageCount / 2) return [pageCount, null];
    return [position * 2, position * 2 + 1];
  };

  function loadPage(page) {
    if (!page) return Promise.resolve();
    if (!loadedPages.has(page)) {
      const image = new Image();
      image.src = pagePath(page);
      const loading = image.decode().catch((error) => {
        loadedPages.delete(page);
        throw error;
      });
      loadedPages.set(page, loading);
    }
    return loadedPages.get(page);
  }

  function setPage(element, page) {
    const image = element.querySelector('img');
    element.classList.toggle('is-empty', !page);
    if (page) {
      image.src = pagePath(page);
      image.alt = `${words('Seite', 'Page')} ${page}`;
    } else {
      image.removeAttribute('src');
      image.alt = '';
    }
  }

  function updateControls() {
    const focusPrevious = document.activeElement === previous && index === 0;
    const focusNext = document.activeElement === next && index === spreadCount() - 1;
    previous.disabled = index === 0;
    next.disabled = index === spreadCount() - 1;
    previous.setAttribute('aria-disabled', String(busy || previous.disabled));
    next.setAttribute('aria-disabled', String(busy || next.disabled));
    if (focusPrevious) next.focus();
    if (focusNext) previous.focus();
    book.setAttribute('aria-busy', String(busy));
    const pages = pagesAt(index).filter(Boolean);
    const label = pages.length === 2 ? `${pages[0]}–${pages[1]}` : String(pages[0]);
    count.textContent = `${words(pages.length === 2 ? 'Seiten' : 'Seite', pages.length === 2 ? 'Pages' : 'Page')} ${label} / ${pageCount}`;
  }

  function paint() {
    const [left, right] = pagesAt(index);
    setPage(leftPage, left);
    setPage(rightPage, right);
    setBookPosition(index);
    updateControls();
  }

  function setBookPosition(position) {
    book.classList.toggle('is-cover', !singlePage && position === 0);
    book.classList.toggle('is-back-cover', !singlePage && position === spreadCount() - 1);
  }

  function removeTurningSheet() {
    turnAnimation?.cancel();
    turnAnimation = null;
    turningSheet?.remove();
    turningSheet = null;
  }

  function setZoomed(zoomed) {
    book.classList.toggle('is-zoomed', zoomed);
    zoom.setAttribute('aria-pressed', String(zoomed));
    zoom.textContent = zoomed ? words('Verkleinern −', 'Zoom out −') : words('Vergrössern +', 'Zoom in +');
    viewport.scrollTop = 0;
    viewport.scrollLeft = zoomed && !singlePage && index === 0 ? viewport.scrollWidth : 0;
  }

  async function turn(direction) {
    const target = index + direction;
    if (busy || target < 0 || target >= spreadCount()) return;
    const currentPages = pagesAt(index);
    const targetPages = pagesAt(target);
    const request = ++generation;
    busy = true;
    status.textContent = '';
    updateControls();
    try {
      await Promise.all([...currentPages, ...targetPages].map(loadPage));
    } catch (error) {
      if (request !== generation || !dialog.open) return;
      console.error('Magazine page failed to load:', error);
      status.textContent = words('Die Seite konnte nicht geladen werden. Bitte versuche es erneut.', 'The page could not be loaded. Please try again.');
      busy = false;
      updateControls();
      return;
    }
    if (request !== generation || !dialog.open) return;
    status.textContent = '';

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      index = target;
      busy = false;
      paint();
      return;
    }

    turningSheet = document.createElement('div');
    turningSheet.className = `magazine-turn magazine-turn-${direction > 0 ? 'next' : 'previous'}`;
    turningSheet.setAttribute('aria-hidden', 'true');
    let frontPage;
    let backPage;
    if (singlePage) {
      setPage(rightPage, targetPages[1]);
      frontPage = currentPages[1];
      backPage = targetPages[1];
    } else if (direction > 0) {
      setPage(rightPage, targetPages[1]);
      frontPage = currentPages[1];
      backPage = targetPages[0];
    } else {
      setPage(leftPage, targetPages[0]);
      frontPage = currentPages[0];
      backPage = targetPages[1];
    }

    const stripCount = 16;
    turningSheet.style.setProperty('--turn-strips', stripCount);
    let parent = turningSheet;
    for (let strip = 0; strip < stripCount; strip += 1) {
      const segment = document.createElement('div');
      segment.className = 'magazine-turn-segment';
      for (const [side, page, imageStrip] of [
        ['front', frontPage, direction > 0 ? strip : stripCount - 1 - strip],
        ['back', backPage, direction > 0 ? stripCount - 1 - strip : strip]
      ]) {
        const face = document.createElement('div');
        face.className = `magazine-turn-face magazine-turn-${side}`;
        if (!singlePage) {
          const gutterOnLeft = (direction > 0) === (side === 'front');
          face.classList.add(gutterOnLeft ? 'gutter-left' : 'gutter-right');
        }
        face.style.setProperty('--image-strip', imageStrip);
        face.style.setProperty('--shadow-position', `${imageStrip * 100 / (stripCount - 1)}%`);
        face.append(document.createElement('img'));
        setPage(face, page);
        segment.append(face);
      }
      parent.append(segment);
      if (strip > 0) {
        segment.animate(
          [{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${direction * 56 / (stripCount - 1)}deg)` }, { transform: 'rotateY(0deg)' }],
          { duration: 700, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' }
        );
      }
      parent = segment;
    }
    book.append(turningSheet);
    setBookPosition(target);
    const angle = direction > 0 ? -180 : 180;
    turnAnimation = turningSheet.animate(
      [{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${direction * -115}deg)` }, { transform: `rotateY(${angle}deg)` }],
      { duration: 700, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' }
    );
    turnAnimation.onfinish = () => {
      if (request !== generation || !dialog.open) return;
      index = target;
      busy = false;
      removeTurningSheet();
      paint();
    };
  }

  previous.addEventListener('click', () => turn(-1));
  next.addEventListener('click', () => turn(1));
  zoom.addEventListener('click', () => setZoomed(!book.classList.contains('is-zoomed')));
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      dialog.close();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      if (event.target === viewport && book.classList.contains('is-zoomed')) return;
      event.preventDefault();
      turn(event.key === 'ArrowRight' ? 1 : -1);
    }
  });
  dialog.querySelector('.magazine-close').addEventListener('click', () => dialog.close());
  viewport.addEventListener('animationend', (event) => {
    if (event.target === viewport && event.animationName === 'artwork-pop-in') {
      dialog.classList.remove('is-room-opening');
    }
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    generation += 1;
    busy = false;
    removeTurningSheet();
    dialog.classList.remove('is-room-opening');
    onVisibilityChange();
  });
  mobile.addEventListener('change', () => {
    const currentPage = pagesAt(index).find(Boolean) ?? 1;
    generation += 1;
    busy = false;
    removeTurningSheet();
    singlePage = mobile.matches;
    index = singlePage ? currentPage - 1 : Math.floor(currentPage / 2);
    status.textContent = '';
    paint();
  });

  return {
    async open({ fromRoom = false } = {}) {
      if (dialog.open) return;
      index = 0;
      singlePage = mobile.matches;
      dialog.classList.toggle('is-room-opening', fromRoom);
      setZoomed(false);
      status.textContent = '';
      busy = true;
      const request = ++generation;
      paint();
      dialog.showModal();
      onVisibilityChange();
      try {
        await loadPage(1);
      } catch (error) {
        if (request !== generation || !dialog.open) return;
        console.error('Magazine cover failed to load:', error);
        status.textContent = words('Das Titelbild konnte nicht geladen werden. Bitte öffne das Magazin erneut.', 'The cover could not be loaded. Please reopen the magazine.');
      }
      if (request !== generation || !dialog.open) return;
      busy = false;
      updateControls();
    }
  };
}
