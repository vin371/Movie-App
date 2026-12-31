import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { StyleProvider, legacyLogicalPropertiesTransformer } from '@ant-design/cssinjs';
import Ribbon from 'antd/es/badge/Ribbon';
import { Button, Icon, Pressable } from './web-controls';

export { Icon };

export function Loading({ message }) {
  return <div className="loading" role="status">{message}</div>;
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

export function PageError({ message }) {
  return <div className="page">
    <h1 className="page-title">Không tải được nội dung</h1>
    <p className="notice">{message}</p><Button className="primary" data-action="home">Thử lại</Button>
  </div>;
}

const emptyLibrary = new Set();
let libraryIds = emptyLibrary;
const libraryListeners = new Set();

export function publishLibrary(items) {
  libraryIds = new Set(items.map(item => item.id));
  for (const notify of libraryListeners) notify();
}

function subscribeLibrary(notify) {
  libraryListeners.add(notify);
  return () => libraryListeners.delete(notify);
}

function LibraryLabel({ saved }) {
  return <><Icon name={saved ? 'check' : 'bookmark'} />{saved ? 'Đã lưu' : 'Lưu phim'}</>;
}

function LibraryButton({ movie, compact = false }) {
  const saved = useSyncExternalStore(subscribeLibrary, () => libraryIds, () => emptyLibrary).has(movie.id);
  return <Button className={compact ? 'secondary icon-button cinema-save' : 'secondary'} data-action="library-toggle" aria-pressed={saved} data-id={movie.id}
    aria-label={compact ? 'Lưu phim' : undefined}>
    {compact ? <Icon name={saved ? 'check' : 'bookmark'} /> : <span className="inline-content"><LibraryLabel saved={saved} /></span>}
  </Button>;
}

function Poster({ src, className = 'poster', lazy = false }) {
  return src ? <img className={className} src={src} alt="" loading={lazy ? 'lazy' : undefined} decoding={lazy ? 'async' : undefined} />
    : <div className={className} />;
}

const ratingFormat = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const currentCinemaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const ribbonTransformers = [legacyLogicalPropertiesTransformer];
const ribbonPalette = {
  hot: ['#b9a3f5', '#181222'],
  upcoming: ['#352b46', '#e8def7'],
  complete: ['#20392f', '#d2f0e2'],
  default: ['#201f27', '#f4f2f7']
};

function MovieRating({ rating }) {
  const score = Number.isFinite(rating) && rating > 0 && rating <= 10 ? ratingFormat.format(rating) : null;
  return <span className="movie-rating" data-rated={Boolean(score)} role="img"
    aria-label={score ? `Điểm ${score} trên 10` : 'Chưa có điểm'} title={score ? `${score}/10` : 'Chưa có điểm'}>
    <Icon name="star" />{score || '—'}
  </span>;
}

function movieRibbon(movie) {
  if (movie.hot) return { label: 'HOT', tone: 'hot' };
  if (movie.cinema) {
    if (movie.released > currentCinemaDate.format(new Date())) return { label: 'Sắp chiếu', tone: 'upcoming' };
    return { label: movie.nowPlaying ? 'Đang chiếu' : 'Chiếu rạp', tone: 'cinema' };
  }
  if (movie.type === 'series') {
    const status = String(movie.status || '').toLowerCase();
    const episode = String(movie.latestEpisode || '');
    if (['completed', 'complete', 'ended'].includes(status) || /^(hoàn tất|trọn bộ|full)(?:\s|\(|$)/i.test(episode)) {
      return { label: 'Trọn bộ', tone: 'complete' };
    }
    if (status === 'ongoing' || /^tập\s*\d/i.test(episode)) return { label: 'Đang cập nhật', tone: 'upcoming' };
  }
  const quality = String(movie.quality || movie.releaseInfo?.split(' · ')[0] || '').trim().toUpperCase();
  if (['4K', 'UHD', 'FHD', 'HD', 'SD'].includes(quality)) return { label: quality === 'UHD' ? '4K' : quality, tone: 'quality' };
  return { label: movie.type === 'series' ? 'Phim bộ' : 'Phim lẻ', tone: 'type' };
}

function MovieCard({ item, eager, selection, children, compactDate = false }) {
  const saved = useSyncExternalStore(subscribeLibrary, () => libraryIds, () => emptyLibrary).has(item.id);
  const ribbon = movieRibbon(item);
  const [ribbonColor, ribbonTextColor] = ribbonPalette[ribbon.tone] || ribbonPalette.default;
  const release = String(item.releaseInfo || '').split(' · ');
  if (ribbon.tone === 'quality' && release[0]?.toUpperCase().replace(/^UHD$/, '4K') === ribbon.label) release.shift();
  const info = item.latestEpisode || release.join(' · ') || item.year;
  return <article className="movie-tile">
    <Pressable className="card" data-action={selection ? undefined : "detail"} aria-pressed={selection?.has(item.id)} onPress={selection ? () => selection.toggle(item.id) : undefined} data-id={item.id} data-type={item.type || 'movie'}>
    <StyleProvider hashPriority="high" transformers={ribbonTransformers}>
      <Ribbon placement="start" className="movie-ribbon" color={ribbonColor}
        text={<span data-tone={ribbon.tone} style={{ color: ribbonTextColor }}
          aria-label={ribbon.tone === 'hot' ? 'Phim nổi bật' : undefined}>{ribbon.label}</span>}>
        <div className="poster-frame"><Poster src={item.poster || item.background} lazy={!eager} /></div>
      </Ribbon>
    </StyleProvider>
    <div className="card-body">
      <div className="card-title">{item.name}</div>
      <div className="movie-card-meta">
        <MovieRating rating={item.rating} />
        {item.cinema && item.released
          ? <time className="card-info" dateTime={item.released}>{item.released.split('-').reverse().slice(0, compactDate ? 2 : 3).join('/')}</time>
          : info && <span className="card-info">{info}</span>}
      </div>
    </div>
    </Pressable>
    {!selection && (children || (saved && <ItemActions label={item.name}><Button data-action="library-remove" data-id={item.id}>Bỏ lưu</Button></ItemActions>))}
    {selection && <span className="selection-marker" aria-hidden="true">{selection.has(item.id) && <Icon name="check" />}</span>}
  </article>;
}

function MovieGrid({ items, className = 'grid', eagerCount = 0 }) {
  return <div className={className}>{items.map((item, index) => <MovieCard key={item.id} item={item} eager={index < eagerCount} />)}</div>;
}

function BrowseAll({ view, label, text = "Xem tất cả" }) {
  return <Pressable className="browse-link" data-view={view} aria-label={label || text}>{text} <Icon name="next" /></Pressable>;
}

function useCatalogFeed(feed, visibleCount) {
  const [page, setPage] = useState(feed.page);
  const [status, setStatus] = useState('');
  const marker = useRef(null);
  const rail = useRef(null);
  const request = useRef(null);
  const scanned = useRef(0);

  async function load(retry = false) {
    if (!feed.page.more || request.current) return;
    if (retry) scanned.current = 0;
    const controller = new AbortController();
    request.current = controller;
    setStatus('loading');
    try {
      const { items, offset, more } = feed.page;
      const next = await feed.load(offset, controller.signal);
      if (controller.signal.aborted) return;
      const unique = new Map(items.map(item => [item.id, item]));
      next.forEach(item => unique.set(item.id, item));
      const added = unique.size > items.length;
      feed.page = { items: [...unique.values()], offset: offset + 20, more: more && next.length > 0 && added };
      setPage(feed.page);
      setStatus('');
    } catch {
      if (!controller.signal.aborted) setStatus('error');
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, [feed]);

  useEffect(() => {
    if (!marker.current || !page.more || status || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      if (visibleCount === 0 && ++scanned.current > 4) setStatus('paused');
      else load();
    }, { root: rail.current, rootMargin: rail.current ? '0px 180px 0px 0px' : '0px 0px 320px 0px' });
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [page, status, visibleCount]);

  return { page, status, marker, rail, load };
}

function FeedEnd({ feed, horizontal }) {
  if (!feed.page.more) return null;
  return <div ref={feed.marker} className={`feed-end${horizontal ? ' feed-end-horizontal' : ''}`}>
    <div className="feed-placeholder" role="status" data-loading={feed.status === 'loading'}>{feed.status === 'loading' ? 'Đang tải thêm phim' : ''}</div>
    {feed.status === 'error' && <Button className="secondary" onPress={() => feed.load(true)}>Thử lại</Button>}
    {feed.status === 'paused' && <Button className="secondary" onPress={() => feed.load(true)}>Tiếp tục tìm</Button>}
  </div>;
}

function MovieRail({ id, title, view, eagerCount, source }) {
  const feed = useCatalogFeed(source);
  const items = feed.page.items;
  if (!items.length) return null;
  return <section id={id} className="movie-shelf" aria-label={title}>
    <div className="section-head"><h2>{title}</h2>
      <div className="section-controls">
        <BrowseAll view={view} label={`Xem tất cả ${title.toLowerCase()}`} />
        <Pressable className="icon-button rail-arrow" data-action="rail" data-id={id} data-index="-1" aria-label="Cuộn về trước"><Icon name="prev" /></Pressable>
        <Pressable className="icon-button rail-arrow" data-action="rail" data-id={id} data-index="1" aria-label="Cuộn sang phải"><Icon name="next" /></Pressable>
      </div>
    </div>
    <div ref={feed.rail} className="rail">
      {items.map((item, index) => <MovieCard key={item.id} item={item} eager={index < eagerCount} />)}
      <FeedEnd feed={feed} horizontal />
    </div>
  </section>;
}

function Progress({ entry }) {
  return entry.duration > 0 && <progress className="watch-progress" max={entry.duration} value={entry.position || 0}
    aria-label="Tiến độ xem" />;
}

function useSelection() {
  const [active, setActive] = useState(false);
  const [ids, setIds] = useState(new Set());
  return {
    active, ids, has: id => ids.has(id),
    enter(id) {
      setActive(true);
      if (id) setIds(new Set([id]));
    },
    exit() { setIds(new Set()); setActive(false); },
    all: ids => setIds(new Set(ids)),
    toggle(id) {
      setIds(previous => {
        const next = new Set(previous);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    }
  };
}

function SelectionTools({ selection, items, remove, action }) {
  if (!selection.active) return items.length > 0 && <Button className="secondary" onPress={() => selection.enter()}>Chọn</Button>;
  return <>
    <Button className="secondary" onPress={() => selection.exit()}>Xong</Button>
    <Button className="secondary" onPress={() => selection.all(selection.ids.size === items.length ? [] : items)}>
      {selection.ids.size === items.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
    </Button>
    <Button className="secondary" disabled={!selection.ids.size} onPress={() => remove([...selection.ids])}>
      {action} ({selection.ids.size})
    </Button>
  </>;
}

function useLongPress(onHold, allowMouse = false) {
  const touch = useRef(null);
  const held = useRef(false);
  const clear = () => { clearTimeout(touch.current?.timer); touch.current = null; };
  useEffect(() => clear, []);
  return {
    onPointerDown(event) {
      held.current = false;
      if ((!allowMouse && event.pointerType !== 'touch') || event.button !== 0 || event.target.closest('.item-menu')) return;
      const { clientX, clientY } = event;
      touch.current = { clientX, clientY, timer: setTimeout(() => {
        held.current = true;
        onHold();
      }, 500) };
    },
    onPointerMove(event) {
      const point = touch.current;
      if (point && Math.hypot(event.clientX - point.clientX, event.clientY - point.clientY) > 8) clear();
    },
    onPointerCancel: clear, onPointerUp: clear, onPointerLeave: clear,
    onContextMenu(event) { if (touch.current || held.current) event.preventDefault(); },
    onClickCapture(event) {
      if (!held.current) return;
      held.current = false;
      event.preventDefault();
      event.stopPropagation();
    }
  };
}

function ItemActions({ label, children }) {
  const menu = useRef(null);
  useEffect(() => {
    const close = event => {
      if (!menu.current?.contains(event.target)) menu.current?.removeAttribute('open');
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  return <details className="item-menu" ref={menu} onKeyDown={event => {
    if (event.key === 'Escape') { menu.current.open = false; menu.current.querySelector('summary').focus(); }
  }}>
    <summary aria-label={`Tùy chọn ${label}`}><Icon name="more" /></summary>
    <div className="item-menu-actions" onClick={() => { menu.current.open = false; }}>{children}</div>
  </details>;
}

export function UndoNotice({ notice, undo }) {
  return notice && <div className="undo-notice" role="status"><span>{notice}</span><Button className="secondary" onPress={undo}>Hoàn tác</Button></div>;
}

function ResumeCard({ entry, selection, onOptions }) {
  const id = entry.movie.id;
  const hold = useLongPress(onOptions || (() => {}), true);
  return <div className="continue-item" {...(onOptions && !selection?.active ? hold : {})}
    onContextMenu={event => {
      if (!onOptions || selection?.active) return;
      event.preventDefault();
      if (event.nativeEvent.pointerType !== 'touch') onOptions();
    }}
    onKeyDown={event => {
      if (!onOptions || selection?.active || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return;
      event.preventDefault();
      onOptions();
    }}>
    <Pressable className="continue-card" data-action={selection?.active ? undefined : 'resume'}
      onPress={selection?.active ? () => selection.toggle(id) : undefined}
      aria-pressed={selection?.active ? selection.has(id) : undefined}
      data-type={entry.movie.type} data-id={id} data-episode={entry.id}>
      <Poster src={entry.movie.background || entry.movie.poster} lazy />
      <span><strong>{entry.movie.name}</strong><span className="resume-card-meta"><MovieRating rating={entry.movie.rating} />
        <small>{entry.episodeTitle || (entry.movie.type === 'series' ? 'Tập gần nhất' : 'Phim lẻ')}
          {entry.duration > entry.position && entry.position > 0 ? ` · Còn ${Math.ceil((entry.duration - entry.position) / 60)} phút` : ''}</small>
      </span>
        <Progress entry={entry} /></span>
    </Pressable>
    {selection?.active ? <span className="selection-marker" aria-hidden="true">{selection.has(id) && <Icon name="check" />}</span> : null}
  </div>;
}

function ResumeEpisodes({ entry, remove }) {
  const selection = useSelection();
  const episodes = entry?.resumeEpisodes || [];
  const movieId = entry?.movie.id;
  const drop = ids => {
    remove([], ids.map(episodeId => ({ movieId, episodeId })));
    selection.exit();
  };
  return <>
    <div className="actions selection-tools"><SelectionTools selection={selection} items={episodes.map(item => item.id)} remove={drop} action="Xóa tập" /></div>
    {episodes.length ? <ul className="resume-episodes">{episodes.map(episode => <li key={episode.id}>
      <label>
        {selection.active && <input type="checkbox" checked={selection.has(episode.id)} onChange={() => selection.toggle(episode.id)} />}
        <span>{episode.episodeTitle || `Tập ${episode.id.split(':').pop()}`}<Progress entry={episode} /></span>
      </label>
      {!selection.active && <Button className="secondary" onPress={() => drop([episode.id])}>Xóa tập</Button>}
    </li>)}</ul> : <p className="notice">Bộ phim này không còn tập xem dở.</p>}
  </>;
}

export function ContinueShelf({ entries, page = false, history = false, removeProgress }) {
  const [list, setList] = useState(entries);
  const selection = useSelection();
  const [pending, setPending] = useState(null);
  const [movie, setMovie] = useState(null);
  const dialog = useRef(null);
  const confirm = useRef(null);
  const options = useRef(null);
  const [actionEntry, setActionEntry] = useState(null);
  const remove = (ids, episodes = []) => {
    setPending({ ids, episodes });
    confirm.current.showModal();
  };
  const applyRemoval = () => {
    if (!pending) return;
    const result = removeProgress(pending.ids, pending.episodes);
    setList(history ? result.history : page ? result.items : result.items.slice(0, 8));
    selection.exit();
    confirm.current.close();
  };
  function manage(entry) {
    setMovie(entry.movie);
    dialog.current.showModal();
  }
  if (!list.length && !page && !pending) return null;
  return <section className={page ? 'page continue-page' : 'continue-shelf'}>
    <div className="section-head">
      {page ? <h1 className="page-title">{history ? 'Lịch sử xem' : 'Xem tiếp'}</h1> : <h2>Xem tiếp</h2>}
      <BrowseAll view={history ? 'resume' : page ? 'watched' : 'resume'} text={history ? 'Xem tiếp' : page ? 'Lịch sử xem' : 'Xem danh sách'} />
    </div>
    {page && <div className="actions selection-tools"><SelectionTools selection={selection} items={list.map(entry => entry.movie.id)} remove={remove} action="Xóa phim" /></div>}
    {list.length ? <div className="continue-list">{list.map(entry => (
      <ResumeCard key={entry.movie.id} entry={entry} selection={page ? selection : null}
        onOptions={removeProgress && (() => {
          if (options.current.open) return;
          setActionEntry(entry);
          options.current.showModal();
        })} />
    ))}</div> : page && <Empty><p>Phim đang xem sẽ xuất hiện ở đây.</p><BrowseAll view="home" text="Khám phá phim" /></Empty>}
    <dialog className="player-dialog resume-action-sheet" ref={options} aria-labelledby="resume-options-title">
      <div className="section-head"><h2 id="resume-options-title">{actionEntry?.movie.name || 'Tùy chọn phim'}</h2>
        <Button className="secondary" onPress={() => options.current.close()}>Đóng</Button></div>
      {actionEntry && <div className="resume-action-list">
        {actionEntry.movie.type === 'series' && <>
          <Button onPress={() => { options.current.close(); manage(actionEntry); }}>Quản lý tập</Button>
          <Button onPress={() => { options.current.close(); remove([], [{ movieId: actionEntry.movie.id, episodeId: actionEntry.id }]); }}>Xóa tập này</Button>
        </>}
        <Button onPress={() => { options.current.close(); remove([actionEntry.movie.id]); }}>Xóa lịch sử phim</Button>
      </div>}
    </dialog>
    <dialog className="player-dialog" ref={dialog} aria-labelledby="resume-episodes-title" onClose={() => setMovie(null)}>
      <div className="section-head"><h2 id="resume-episodes-title">{movie?.name}</h2>
        <Button className="secondary" onPress={() => dialog.current.close()}>Đóng</Button></div>
      {movie && <ResumeEpisodes key={movie.id} entry={list.find(entry => entry.movie.id === movie.id)} remove={remove}
        />}
    </dialog>
    <dialog className="player-dialog" ref={confirm} aria-labelledby="confirm-history-title" onClose={() => { if (!confirm.current?.open) setPending(null); }}>
      <h2 id="confirm-history-title">Xóa vĩnh viễn?</h2>
      <p>Tiến độ và lịch sử của {pending?.episodes.length ? `${pending.episodes.length} tập` : `${pending?.ids.length || ''} phim`} sẽ bị xóa.</p>
      <div className="actions">
        <Button className="secondary" onPress={() => confirm.current.close()}>Hủy</Button>
        <Button className="primary" onPress={applyRemoval}>Xóa vĩnh viễn</Button>
      </div>
    </dialog>
  </section>;
}

function FeaturedHero({ movies }) {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const movie = movies[index] || movies[0];
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  useEffect(() => {
    if (movies.length < 2 || hovered || focused || hidden) return;
    const timer = setTimeout(() => setIndex(current => (current + 1) % movies.length), 6000);
    return () => clearTimeout(timer);
  }, [index, movies.length, hovered, focused, hidden]);
  if (!movie) return null;
  return <section className="hero" aria-label="Phim nổi bật"
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }}
    onPointerLeave={() => setHovered(false)}
    onFocus={event => { if (event.target.matches(':focus-visible')) setFocused(true); }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    {(movie.background || movie.poster) && <img className="hero-image" src={movie.background || movie.poster} alt="" fetchpriority={index === 0 ? 'high' : 'auto'} />}
    <div className="hero-inner"><div className="hero-content">
      <h1>{movie.name}</h1>
      <div className="meta-line"><MovieRating rating={movie.rating} /><span>{movie.type === 'series' ? 'Phim bộ' : 'Phim lẻ'}</span><span>{movie.year || movie.releaseInfo}</span></div>
      {movie.description && <p className="hero-copy">{movie.description}</p>}
      <div className="actions">
        <Button className="primary" data-action="detail" data-id={movie.id} data-type={movie.type || 'movie'}><Icon name="play" />Xem phim</Button>
        <LibraryButton movie={movie} />
      </div>
    </div></div>
  </section>;
}

export function Home({ movie, featured = [], feeds, nowPlaying, loadTimeline }) {
  const [cinema, setCinema] = useState(feeds.nowPlaying);
  useEffect(() => {
    let active = true;
    nowPlaying?.then(feed => { if (active && (feed.timeline || feed.page.items.length)) setCinema(feed); });
    return () => { active = false; };
  }, [nowPlaying]);
  return <>
    <FeaturedHero movies={featured.length ? featured : movie ? [movie] : []} />
    <div className="home-content">
      {cinema?.timeline && loadTimeline
        ? <CinemaTimeline initial={cinema.timeline} loadTimeline={loadTimeline} />
        : <CinemaSpotlight items={cinema?.page.items || []} fallback={feeds.cinema} />}
      <nav className="home-categories" aria-label="Khám phá danh mục">
        {[['new', 'Phim mới'], ['movies', 'Phim lẻ'], ['cinema', 'Chiếu rạp'], ['series', 'Thể loại']].map(([view, name]) =>
          <Button key={view} className="secondary" data-view={view}>{name}</Button>)}
      </nav>
      <MovieRail id="shows" title="Phim bộ mới cập nhật" source={feeds.shows} view="series" eagerCount={3} />
      <MovieRail id="latest" title="Phim mới cập nhật" source={feeds.latest} view="new" />
      <MovieRail id="movies" title="Phim lẻ" source={feeds.movies} view="movies" />
    </div>
  </>;
}

export function CatalogPage({ title, subtitle, items, empty, local = false, gridClass }) {
  return <div className="page catalog-page"><header className="page-heading"><h1 className="page-title">{title}</h1>
    {subtitle && <p className="page-subtitle">{subtitle}</p>}</header>
    {items.length ? <MovieGrid items={items} className={gridClass} /> : <Empty>
      {local && <Icon name="bookmark" />}<p>{empty}</p>
      {local && <Button className="primary" data-action="home">Khám phá phim</Button>}
    </Empty>}
  </div>;
}

export function PagedCatalog({ title, source, empty }) {
  const feed = useCatalogFeed(source);
  return <><CatalogPage title={title} items={feed.page.items} empty={empty} /><FeedEnd feed={feed} /></>;
}

function CinemaSpotlight({ items, fallback }) {
  if (!items.length) return fallback?.page.items.length
    ? <MovieRail id="cinema" title="Phim chiếu rạp" source={fallback} view="cinema" />
    : null;
  const ordered = [...items].sort((a, b) => (b.released || '').localeCompare(a.released || '') || (b.popularity || 0) - (a.popularity || 0));
  return <section className="cinema-spotlight" aria-labelledby="cinema-spotlight-title">
    <div className="section-head"><h2 id="cinema-spotlight-title">Rạp hôm nay</h2><BrowseAll view="cinema" /></div>
    <MovieGrid items={ordered.slice(0, 6)} className="cinema-spotlight-grid" />
  </section>;
}

const timelineStep = { future: -1, past: 1 };
const timelineDirections = Object.keys(timelineStep);

function scrollCinemaRail(node, direction) {
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  node.scrollBy({ left: timelineStep[direction] * node.clientWidth * 0.8, behavior });
}

function CinemaTimeline({ initial, loadTimeline }) {
  const [feed, setFeed] = useState({ items: initial.items, future: initial.future, past: initial.past });
  const [status, setStatus] = useState({});
  const requests = useRef({});
  const rail = useRef(null);
  const position = useRef(null);
  const centered = useRef(false);

  async function load(direction, manual = false) {
    if (!feed[direction] || requests.current[direction]) return;
    const controller = new AbortController();
    requests.current[direction] = controller;
    setStatus(value => ({ ...value, [direction]: 'loading' }));
    try {
      const page = await loadTimeline(feed[direction], controller.signal);
      if (controller.signal.aborted) return;
      const node = rail.current;
      const left = node.getBoundingClientRect().left;
      const first = Array.from(node.querySelectorAll('[data-cinema-item]')).find(card => card.getBoundingClientRect().right > left);
      if (page.items.length && first) position.current = {
        id: first.dataset.cinemaItem, offset: first.getBoundingClientRect().left - left, move: manual ? direction : null
      };
      setFeed(current => {
        const movies = new Map(current.items.map(movie => [movie.id, movie]));
        for (const movie of page.items) if (!movies.has(movie.id)) movies.set(movie.id, movie);
        return { ...current, [direction]: page[direction], items: [...movies.values()]
          .sort((a, b) => b.released.localeCompare(a.released) || b.popularity - a.popularity || a.id.localeCompare(b.id)) };
      });
      setStatus(value => ({ ...value, [direction]: '' }));
    } catch {
      if (!controller.signal.aborted) setStatus(value => ({ ...value, [direction]: 'error' }));
    } finally {
      if (requests.current[direction] === controller) delete requests.current[direction];
    }
  }

  useLayoutEffect(() => {
    const node = rail.current;
    const left = node.getBoundingClientRect().left;
    const cards = Array.from(node.querySelectorAll('[data-cinema-item]'));
    if (!centered.current && cards.length) {
      const firstReleased = cards.find(card => card.dataset.released <= initial.today);
      if (firstReleased) node.scrollLeft += firstReleased.getBoundingClientRect().left - left - 4;
      centered.current = true;
    } else if (position.current) {
      const { id, offset, move } = position.current;
      const anchor = cards.find(card => card.dataset.cinemaItem === id);
      if (anchor) node.scrollLeft += anchor.getBoundingClientRect().left - left - offset;
      if (move) scrollCinemaRail(node, move);
    }
    position.current = null;
  }, [feed.items, initial.today]);

  useEffect(() => () => {
    Object.values(requests.current).forEach(controller => controller.abort());
  }, []);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) load(entry.target.dataset.edge);
      }
    }, { root: rail.current, rootMargin: '0px 96px' });
    for (const direction of timelineDirections) {
      if (feed[direction] && !status[direction]) observer.observe(rail.current.querySelector(`[data-edge="${direction}"]`));
    }
    return () => observer.disconnect();
  }, [feed, status]);

  function step(direction) {
    const node = rail.current;
    const remaining = direction === 'future' ? node.scrollLeft : node.scrollWidth - node.clientWidth - node.scrollLeft;
    if (remaining > 8) scrollCinemaRail(node, direction);
    else load(direction, true);
  }

  const period = movie => movie.released > initial.today ? 'Sắp chiếu' : movie.released >= initial.start
    ? 'Mới tuần này' : movie.nowPlaying ? 'Đang chiếu' : 'Đã chiếu';
  return <section className="cinema-spotlight cinema-timeline" aria-labelledby="cinema-spotlight-title">
    <div className="section-head">
      <h2 id="cinema-spotlight-title">Phim mới ra rạp</h2>
      <div className="cinema-timeline-actions">
        <BrowseAll view="cinema" label="Xem tất cả phim chiếu rạp" />
        <div className="cinema-timeline-arrows">
          <Button className="secondary icon-button" aria-label="Về phim sắp chiếu" onPress={() => step('future')}><Icon name="prev" /></Button>
          <Button className="secondary icon-button" aria-label="Về các tuần trước" onPress={() => step('past')}><Icon name="next" /></Button>
        </div>
      </div>
    </div>
    <div className="cinema-timeline-rail" role="region" aria-label="Lịch phim chiếu rạp" tabIndex={0} ref={rail}
      onKeyDown={event => {
        if (event.target !== rail.current || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        step(event.key === 'ArrowLeft' ? 'future' : 'past');
      }}>
      <span className="cinema-timeline-edge" data-edge="future" aria-hidden="true" />
      {feed.items.map((movie, index) => {
        const label = period(movie);
        return <div className="cinema-timeline-item" key={movie.id} data-cinema-item={movie.id} data-released={movie.released}>
          <span className="cinema-period">{(!index || period(feed.items[index - 1]) !== label) && label}</span>
          <MovieCard item={movie} compactDate />
        </div>;
      })}
      <span className="cinema-timeline-edge" data-edge="past" aria-hidden="true" />
    </div>
    {timelineDirections.some(direction => status[direction]) && <div className="cinema-timeline-status">
      {timelineDirections.some(direction => status[direction] === 'loading') && <span role="status">Đang tải phim…</span>}
      {timelineDirections.filter(direction => status[direction] === 'error').map(direction =>
        <Button key={direction} className="secondary" onPress={() => load(direction)}>
          {direction === 'future' ? 'Thử lại phim sắp chiếu' : 'Thử lại các tuần trước'}
        </Button>)}
    </div>}
    {!feed.items.length && !feed.future && !feed.past && <p className="notice">Chưa có lịch phim chiếu rạp</p>}
  </section>;
}

const cinemaDate = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
const formatCinemaDate = day => cinemaDate.format(new Date(day + 'T00:00:00Z'));

function CinemaArchive({ loadWeek }) {
  const [feed, setFeed] = useState({ groups: [], next: { week: 1, page: 1 } });
  const [status, setStatus] = useState('');
  const active = useRef(null);
  const marker = useRef(null);
  const seen = useRef(new Set());
  async function load() {
    if (!feed.next || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setStatus('loading');
    try {
      const result = await loadWeek(feed.next, controller.signal);
      if (controller.signal.aborted) return;
      const items = result.items.filter(movie => {
        if (seen.current.has(movie.id)) return false;
        seen.current.add(movie.id);
        return true;
      });
      const groups = [...feed.groups];
      if (items.length && groups.at(-1)?.start === result.start) {
        const last = groups.at(-1);
        groups[groups.length - 1] = { ...last, items: [...last.items, ...items] };
      } else if (items.length) {
        groups.push({ start: result.start, end: result.end, items });
      }
      setFeed({ groups, next: result.next });
      setStatus('');
    } catch {
      if (!controller.signal.aborted) setStatus('error');
    } finally {
      if (active.current === controller) active.current = null;
    }
  }
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (!feed.next || status || !marker.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      load();
    }, { rootMargin: '0px 0px 240px' });
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [feed, status]);
  return <section className="cinema-archive" aria-labelledby="cinema-archive-title">
    <h2 id="cinema-archive-title">Các tuần trước</h2>
    {feed.groups.map(group => <section className="cinema-week" key={group.start}>
      <h3>{formatCinemaDate(group.start)} – {formatCinemaDate(group.end)}</h3>
      <MovieGrid items={group.items} className="grid cinema-archive-grid" />
    </section>)}
    {feed.next && <div ref={marker} className="cinema-archive-controls">
      {status === 'loading' && <p role="status">Đang tải phim…</p>}
      {status === 'error' && <p role="status">Chưa tải được các tuần trước</p>}
      {status === 'error' && <Button className="secondary" onPress={load}>Thử lại</Button>}
    </div>}
    {!feed.next && !feed.groups.length && <p className="notice">Chưa có phim trong các tuần trước</p>}
  </section>;
}

export function CinemaCatalog({ source, loadWeek, showCredits = false }) {
  const feed = useCatalogFeed(source);
  const [order, setOrder] = useState('recent');
  const hasCinemaDates = feed.page.items.some(item => item.cinema && item.released);
  const items = order === 'recent'
    ? [...feed.page.items].sort((a, b) => (b.released || '').localeCompare(a.released || '') || (b.popularity || 0) - (a.popularity || 0))
    : [...feed.page.items].sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  return <div className="page catalog-page">
    <header className="page-heading cinema-catalog-heading">
      <h1 className="page-title">Phim chiếu rạp</h1>
      {hasCinemaDates && <select aria-label="Sắp xếp phim rạp" value={order} onChange={event => setOrder(event.target.value)}>
        <option value="recent">Mới nhất</option>
        <option value="popular">Nổi bật</option>
      </select>}
    </header>
    {items.length ? <MovieGrid items={items} /> : <Empty><p>Chưa tải được danh sách phim chiếu rạp.</p></Empty>}
    {showCredits && <details className="cinema-credits"><summary>Nguồn dữ liệu</summary><TmdbCredit /></details>}
    <FeedEnd feed={feed} />
    {loadWeek && <CinemaArchive loadWeek={loadWeek} />}
  </div>;
}

let youtubeApi;
function loadYoutubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  youtubeApi ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(fail, 8000);
    function fail() {
      clearTimeout(timeout);
      script.remove();
      delete window.onYouTubeIframeAPIReady;
      reject(new Error('Trailer unavailable'));
    }
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      delete window.onYouTubeIframeAPIReady;
      resolve(window.YT);
    };
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = fail;
    document.head.append(script);
  }).catch(error => {
    youtubeApi = undefined;
    throw error;
  });
  return youtubeApi;
}

function CinemaTrailer({ id, title }) {
  const container = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const host = container.current;
    const frame = document.createElement('iframe');
    const params = new URLSearchParams({ enablejsapi: '1', origin: window.location.origin, playsinline: '1' });
    frame.src = 'https://www.youtube-nocookie.com/embed/' + id + '?' + params;
    frame.title = 'Trailer ' + title;
    frame.allowFullscreen = true;
    frame.allow = 'encrypted-media; picture-in-picture';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    host.append(frame);
    let closed = false;
    let player;
    const fail = () => {
      clearTimeout(timeout);
      if (!closed) setFailed(true);
    };
    const timeout = setTimeout(fail, 15000);
    loadYoutubeApi().then(api => {
      if (closed) return;
      player = new api.Player(frame, {
        events: { onReady: () => clearTimeout(timeout), onError: fail }
      });
    }).catch(fail);
    return () => {
      closed = true;
      clearTimeout(timeout);
      player?.destroy();
      frame.remove();
    };
  }, [id, title]);
  return <>
    <div ref={container} className="cinema-trailer-frame" hidden={failed} />
    {failed && <div className="cinema-trailer-error">
      <p role="status">Chưa phát được trailer ở đây.</p>
      <TrailerFallback trailerId={id} label="Mở trên YouTube" />
    </div>}
  </>;
}

export function CinemaDetail({ movie }) {
  const [showTrailer, setShowTrailer] = useState(false);
  const trailer = useRef(null);
  const trailerId = /^[A-Za-z0-9_-]{11}$/.test(movie.trailerId || '') ? movie.trailerId : null;
  const artwork = movie.poster || movie.background;
  return <div className="page cinema-detail">
    <PageBack />
    <div className={artwork ? 'cinema-detail-layout has-artwork' : 'cinema-detail-layout'}>
      {artwork && <Poster src={artwork} className="cinema-detail-poster" />}
      <header className="cinema-detail-heading">
        <h1>{movie.name}</h1>
        {movie.runtime && <p>{movie.runtime}</p>}
      </header>
      <div className="cinema-detail-actions">
        {movie.onlineId && <Button className="primary" data-action="cinema-play" data-id={movie.onlineId}><Icon name="play" />Xem phim</Button>}
        {trailerId && <Button className={movie.onlineId ? 'secondary' : 'primary'} aria-haspopup="dialog"
          onPress={() => { trailer.current.showModal(); setShowTrailer(true); }}>
          {!movie.onlineId && <Icon name="play" />}{movie.onlineId ? 'Trailer' : 'Xem trailer'}
        </Button>}
        <LibraryButton movie={movie} compact />
        {!trailerId && <p className="cinema-trailer-note">{movie.trailerUnavailable ? 'Chưa tải được trailer' : 'Chưa có trailer'}</p>}
      </div>
      <div className="cinema-detail-summary">
        {movie.description && <section><h2>Nội dung</h2><p>{movie.description}</p></section>}
        <section className="movie-facts" aria-label="Thông tin phim"><MovieFacts movie={movie} extra={{ released: movie.released }} /></section>
      </div>
    </div>
    {trailerId && <dialog className="player-dialog cinema-trailer-dialog" ref={trailer}
      aria-labelledby="cinema-trailer-title" onClose={() => setShowTrailer(false)}>
      <header className="cinema-trailer-heading">
        <div><p>Trailer</p><h2 id="cinema-trailer-title">{movie.name}</h2></div>
        <Button className="secondary icon-button" aria-label="Đóng trailer" onPress={() => trailer.current.close()}><Icon name="clear" /></Button>
      </header>
      {showTrailer && <CinemaTrailer id={trailerId} title={movie.name} />}
    </dialog>}
  </div>;
}

const seriesFields = [
  ['status', 'Tình trạng', item => {
    if (item.status === 'completed' || /^(?:full|hoàn tất|hoàn thành)\b/i.test(item.latestEpisode || '')) return ['Đã hoàn thành'];
    if (item.status === 'ongoing') return ['Đang chiếu'];
    return [];
  }],
  ['genres', 'Thể loại', item => item.genres],
  ['year', 'Năm', item => item.year],
  ['country', 'Quốc gia', item => item.country]
];

function filterValues(read, item) {
  return [read(item)].flat().filter(Boolean).map(String);
}

function SeriesResults({ source, current, following, options }) {
  const readVisible = items => items.filter(item => (current.feed !== 'episodes' || /\d/.test(item.latestEpisode || '')) &&
    seriesFields.every(([key, , read]) => !current[key] || filterValues(read, item).includes(current[key])));
  const feed = useCatalogFeed(source, readVisible(source.page.items).length);
  const items = current.feed === 'following' ? following : feed.page.items;
  items.forEach(item => options.set(item.id, item));
  const filtered = readVisible(items);
  return <>
    {filtered.length ? <MovieGrid items={filtered} /> : feed.status !== 'loading' && <Empty>Chưa thấy phim phù hợp.</Empty>}
    {current.feed !== 'following' && <FeedEnd feed={feed} />}
  </>;
}

const seriesTabs = [['', 'Tất cả'], ['following', 'Đang theo dõi'], ['episodes', 'Mới có tập']];

export function SeriesPage({ filters, updateFilters, following, sourceFor, options }) {
  const [current, setCurrent] = useState(filters);
  const [draft, setDraft] = useState(current);
  const dialog = useRef(null);
  const change = next => {
    updateFilters(next);
    setCurrent(next);
  };
  const count = seriesFields.filter(([key]) => current[key]).length;
  const query = JSON.stringify([current.feed, ...seriesFields.map(([key]) => current[key] || '')]);
  return <div className="page catalog-page series-page">
    <header className="page-heading"><h1 className="page-title">Phim bộ</h1></header>
    <div className="series-toolbar">
      <div className="plain-tabs" role="group" aria-label="Danh mục phim bộ">
        {seriesTabs.map(([value, title]) => <Pressable key={value} aria-pressed={(current.feed || '') === value}
          onPress={() => change({ ...current, feed: value })}>{title}</Pressable>)}
      </div>
      <Button className="secondary filter-trigger" aria-haspopup="dialog" onPress={event => {
        const bounds = event.currentTarget.getBoundingClientRect();
        dialog.current.style.setProperty('--filter-top', `${Math.min(bounds.bottom + 8, window.innerHeight * .3)}px`);
        dialog.current.style.setProperty('--filter-end', `${Math.max(16, window.innerWidth - bounds.right)}px`);
        setDraft(current);
        dialog.current.showModal();
      }}><Icon name="filter" /><span>Lọc{count ? ` (${count})` : ''}</span></Button>
    </div>
    <dialog className="player-dialog filter-dialog" ref={dialog} aria-labelledby="series-filter-heading">
      <div className="section-head"><h2 id="series-filter-heading">Bộ lọc</h2><Pressable className="icon-button" aria-label="Đóng" onPress={() => dialog.current.close()}><Icon name="clear" /></Pressable></div>
      {seriesFields.map(([key, label, read]) => {
        const values = [...new Set([...options.values()].flatMap(item => filterValues(read, item)))].sort((a, b) => key === 'year' ? Number(b) - Number(a) : a.localeCompare(b, 'vi'));
        if (!values.length) return null;
        return <fieldset key={key} className="filter-field"><legend>{label}</legend>
          <div className="filter-options">{['', ...values].map(value =>
            <Pressable key={value} className="secondary" aria-pressed={(draft[key] || '') === value}
              onPress={() => setDraft({ ...draft, [key]: value })}>{value || 'Tất cả'}</Pressable>)}</div>
        </fieldset>;
      })}
      <div className="actions"><Button className="secondary" onPress={() => setDraft({ feed: current.feed })}>Đặt lại</Button>
        <Button className="primary" onPress={() => { change(draft); dialog.current.close(); }}>Áp dụng</Button></div>
    </dialog>
    <SeriesResults key={query} source={sourceFor(query)} current={current} following={following} options={options} />
  </div>;
}

function LibraryTile({ item, selection, remove }) {
  const hold = useLongPress(() => selection.enter(item.id));
  return <div {...hold}>
    <MovieCard item={item} selection={selection.active ? selection : null}>
      <ItemActions label={item.name}><Button onPress={() => remove([item.id])}>Bỏ lưu</Button></ItemActions>
    </MovieCard>
  </div>;
}

export function LibraryPage({ items, following, removeSaved }) {
  const [tab, setTab] = useState('saved');
  const [savedItems, setSavedItems] = useState(items);
  const [mutation, setMutation] = useState(null);
  const selection = useSelection();
  useEffect(() => setSavedItems(items), [items]);
  const list = tab === 'saved' ? savedItems : following;
  const remove = ids => {
    const result = removeSaved(ids);
    setSavedItems(result.items);
    setMutation({ undo: result.undo, label: `Đã bỏ lưu ${ids.length} phim` });
    selection.exit();
  };
  return <div className="page catalog-page">
    <h1 className="page-title">Tủ phim</h1>
    <div className="series-toolbar">
      <div className="plain-tabs" role="group" aria-label="Tủ phim">
        {[['saved', 'Đã lưu'], ['following', 'Đang theo dõi']].map(([value, label]) =>
          <Pressable key={value} aria-pressed={tab === value} onPress={() => { setTab(value); selection.exit(); }}>{label}</Pressable>)}
      </div>
    </div>
    {tab === 'saved' && <div className="actions selection-tools"><SelectionTools selection={selection} items={list.map(item => item.id)} remove={remove} action="Bỏ lưu" /></div>}
    <UndoNotice notice={mutation?.label} undo={() => { setSavedItems(mutation.undo()); setMutation(null); }} />
    {list.length ? (tab === 'saved' ? <div className="grid">{list.map(item =>
      <LibraryTile key={item.id} item={item} selection={selection} remove={remove} />)}</div> : <MovieGrid items={list} />)
      : <Empty>{tab === 'saved' ? 'Phim bạn lưu sẽ xuất hiện ở đây.' : 'Chọn Theo dõi ở trang chi tiết phim bộ.'}</Empty>}
  </div>;
}

function TmdbCredit() {
  return <><p>Thông tin phim từ <a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer">
    <img src="/pwa/tmdb-logo.svg" alt="TMDB" className="tmdb-credit-logo" />
  </a></p><p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p></>;
}

export function SupportPage({ section }) {
  const titles = { more: 'Thêm', about: 'Giới thiệu', help: 'Trợ giúp' };
  return <div className="page support-page">
    <PageBack />
    <h1 className="page-title">{titles[section]}</h1>
    {section === 'more' && <div className="support-actions">
      <Button className="secondary" data-view="about">Giới thiệu</Button>
      <Button className="secondary" data-view="help">Trợ giúp</Button>
    </div>}
    {section === 'about' && <><p>CPMV Play giúp bạn tìm phim, lưu Tủ phim và xem tiếp. Tủ phim và tiến độ xem được lưu riêng trên từng trình duyệt hoặc bản cài.</p><TmdbCredit /></>}
    {section === 'help' && <p>Nếu một nguồn không phát, hãy thử lại hoặc chọn nguồn khác. Nếu cần liên hệ hỗ trợ, chọn Báo lỗi trong trình phát.</p>}
  </div>;
}

export function SearchPage({ query }) {
  return <div className="page search-page"><header className="page-heading"><h1 className="page-title">Tìm kiếm</h1>
    <div className="search-control" role="search">
      <Icon name="search" />
      <input type="search" className="search-input" id="search-box" aria-label="Tên phim" placeholder="Nhập tên phim…" autoComplete="off" maxLength={160} defaultValue={query} />
      <Pressable className="icon-button clear-search" data-action="search-clear" aria-label="Xóa tìm kiếm"><Icon name="clear" /></Pressable>
      <Pressable className="icon-button voice-button" data-action="voice-search" aria-label="Tìm phim bằng giọng nói" aria-pressed="false">
        <span className="inline-content" data-voice-icon><Icon name="mic" /></span>
      </Pressable>
    </div>
    <div className="voice-session" id="voice-session" hidden>
      <div className="voice-session-copy">
        <strong id="voice-session-status" role="status" />
        <div className="voice-meter">
          <meter id="voice-level" aria-label="Mức âm lượng mic" min="0" max="1" value="0" />
          <span id="voice-elapsed" aria-hidden="true">0:00</span>
        </div>
      </div>
      <Button className="secondary" id="voice-cancel">Hủy</Button>
    </div>
    <p className="voice-status" id="voice-status" role="status" hidden /></header>
    <div id="search-results" />
  </div>;
}

export function SearchResults({ items, suggestion }) {
  const [type, setType] = useState('');
  const filtered = type ? items.filter(item => (item.type || 'movie') === type) : items;
  return <>
    <div className="search-toolbar"><div className="filter-bar" role="group" aria-label="Loại phim">{[['', 'Tất cả'], ['series', 'Phim bộ'], ['movie', 'Phim lẻ']].map(([value, label]) => <Button key={value} className="secondary" aria-pressed={type === value} onPress={() => setType(value)}>{label}</Button>)}</div>
      <p className="search-count" role="status">{filtered.length} kết quả</p>
    </div>
    {suggestion && <div className="search-suggestion"><span>Có thể bạn muốn tìm</span>
      <Pressable className="suggestion-title" data-action="search-suggestion" data-query={suggestion}>{suggestion}</Pressable>
    </div>}
    {filtered.length ? <MovieGrid items={filtered} className="grid search-results-grid" /> : <Empty>Không có phim thuộc loại này.</Empty>}
  </>;
}

export function MovieFacts({ movie, extra = {} }) {
  const list = (values, limit = 8) => (Array.isArray(values) ? values : [values])
    .filter(value => typeof value === 'string' && value.trim() && !/^(?:đang cập nhật|cập nhật|unknown|n\/a|-|\?)$/i.test(value.trim()))
    .slice(0, limit).join(', ');
  const date = extra.released;
  const release = date ? <time dateTime={date}>{date.split('-').reverse().join('/')}</time> : (/^\d{4}$/.test(movie.year) ? movie.year : null);
  const facts = [
    [extra.seriesPremiere ? 'Khởi chiếu loạt phim' : date ? 'Ngày phát hành' : 'Năm phát hành', release],
    ['Tên gốc', movie.originalName !== movie.name && list(movie.originalName)],
    ['Tên khác', list(movie.alternateNames, 3)],
    ['Đạo diễn', list(extra.director ?? movie.director)],
    ['Biên kịch / Tác giả', list(extra.writer ?? movie.writer)],
    ['Diễn viên', list(extra.cast ?? movie.cast)],
    ['Thể loại', list(extra.genres ?? movie.genres)],
    ['Quốc gia', list(extra.country ?? movie.country)]
  ].filter(([, value]) => value);
  if (!facts.length) return null;
  return <><h2>Thông tin phim</h2><dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></>;
}

function PageBack() {
  return <div className="page-back-row"><Button className="back" data-action="back"><Icon name="back" />Quay lại</Button></div>;
}

export function MovieDetail({ movie, showEpisodes, resumeTitle, following, shareWarning }) {
  const artwork = movie.background || movie.poster;
  return <div className="detail-page">
    <PageBack />
    <section className="detail-hero" aria-label={movie.name}>
      {artwork && <img className="detail-hero-image" src={artwork} alt="" />}
      <div className="detail-hero-inner">

        <div className="detail-intro">
          <h1>{movie.name}</h1>
          <div className="meta-line">
            <span>{movie.type === 'series' ? 'Phim bộ' : 'Phim lẻ'}</span>
            {(movie.year || movie.releaseInfo) && <span>{movie.year || movie.releaseInfo}</span>}
            {movie.runtime && <span>{movie.runtime}</span>}
          </div>
          <div className="actions">
            <Button className="primary" data-action="start-detail"><Icon name="play" />{resumeTitle || (showEpisodes ? 'Xem từ tập 1' : 'Xem phim')}</Button>
            <LibraryButton movie={movie} />
            <Button className="secondary" data-action="share-title">Chia sẻ phim</Button>
            {movie.type === 'series' && <Button className="secondary" data-action="follow-toggle" data-id={movie.id} aria-pressed={following}>{following ? 'Đang theo dõi' : 'Theo dõi'}</Button>}
          </div>
        </div>
      </div>
    </section>
    <div className="page detail-content">
      <div className="detail-main">
        {shareWarning && <Notice message="Tập trong liên kết không còn khả dụng. Hãy chọn một tập khác." />}
        {showEpisodes ? <section id="episode-browser" /> : <section id="audio-picker" />}
      </div>
      <aside className="detail-info">
        {movie.description && <section className="synopsis-detail"><h2>Nội dung</h2><p>{movie.description}</p></section>}
        <section className="movie-facts" id="movie-facts" />
      </aside>
    </div>
  </div>;
}

export function Notice({ message }) {
  return <p className="notice">{message}</p>;
}

export function EpisodePicker({
  videos, last, pages, page, onJump, onRange, jumpId, player, pendingId, seasons, season, onSeason, progress, audioModes, selectedAudio, audioError, onAudio, artwork
}) {
  const start = page * 25;
  return <div className={player ? 'episode-panel' : 'detail-episode-panel'}>
    <div className="episode-heading" tabIndex={-1}>
      <div className="episode-heading-copy">
        <h2>{player ? 'Danh sách tập' : 'Tập phim'}</h2>
        <small>{videos.length} tập</small>
      </div>
      <div className="episode-settings">
        {seasons.length > 1 ? <select value={season} onChange={onSeason} aria-label="Mùa phim">
          {seasons.map(value => <option key={value} value={value}>Mùa {value}</option>)}
        </select> : null}
        {!player && audioModes?.length > 1 && <select aria-label="Phiên bản" value={selectedAudio || ''}
          onChange={event => onAudio(event.target.value)}>
          <option value="" disabled>Phiên bản</option>{audioModes.map(mode => <option key={mode}>{mode}</option>)}
        </select>}
        {!player && audioModes?.length === 1 && <span className="episode-meta">{audioModes[0]}</span>}
        {!player && audioError && <Button className="secondary" data-action="audio-retry">Thử tải bản tiếng</Button>}
      </div>
    </div>
    {pages > 1 && <form className="episode-tools" onSubmit={onJump}>
      <select aria-label="Khoảng tập" value={page} onChange={onRange}>
        {Array.from({ length: pages }, (_, i) => {
          const first = i * 25;
          const last = Math.min(first + 25, videos.length) - 1;
          return <option key={i} value={i}>Tập {videos[first].episode || first + 1}–{videos[last].episode || last + 1}</option>;
        })}
      </select>
      <input name="episode-number" aria-label="Số tập" placeholder="Đến tập" type="text"
        inputMode="numeric" pattern="[0-9]+" required />
      <Button className="secondary" type="submit">Đi</Button>
    </form>}
    <div className={player ? 'episode-list' : 'detail-episode-list'}>{videos.slice(start, start + 25).map((video, index) => {
      const active = video.id === last;
      const pending = player && video.id === pendingId;
      const saved = progress?.[video.id];
      const number = video.episode || String(video.title || '').match(/\d+/)?.[0] || start + index + 1;
      const title = video.title && !/^(?:tập|ep\.?)[\s.]*\d+$/i.test(video.title.trim()) ? video.title : `Tập ${number}`;
      const metadata = episodeWatchLabel(video.runtime, saved);
      return <Pressable key={video.id} className={`episode-chip${active ? ' is-current' : ''}${video.id === jumpId ? ' is-jump-target' : ''}`} data-jump-target={video.id === jumpId || undefined} data-action={player ? 'player-episode' : 'streams'} data-id={video.id} aria-current={active || undefined} aria-busy={pending || undefined}>
        <EpisodeArt key={JSON.stringify([video.thumbnail, artwork])} thumbnail={video.thumbnail} artwork={artwork} number={number} progress={saved} live={player && active} />
        <span className="episode-row-main"><strong>{title}</strong>
          <span className="episode-meta-row">
            <small className="episode-watch-label" data-runtime={video.runtime} hidden={!metadata}>{metadata}</small>
            {player && <small className="episode-playing episode-pending" hidden={!pending}>Đang mở tập</small>}
            {player && active && <small className="episode-playing">Đang phát</small>}
          </span>
        </span>
      </Pressable>;
    })}</div>
  </div>;
}

export function episodeWatchLabel(runtime, progress) {
  const duration = progress?.duration;
  const knownDuration = Number.isFinite(duration) && duration > 0;
  const length = runtime || (knownDuration ? `${Math.max(1, Math.round(duration / 60))} phút` : '');
  const status = progress?.completed ? 'Đã xem' : knownDuration && progress.position > 0
    ? `${Math.min(99, Math.floor(progress.position * 100 / duration))}%` : '';
  return [length, status].filter(Boolean).join(' · ');
}

function EpisodeArt({ thumbnail, artwork, number, progress, live }) {
  const [failedCount, setFailedCount] = useState(0);
  const image = [...new Set([thumbnail, artwork].filter(Boolean))][failedCount];
  const duration = progress?.duration > 0 ? progress.duration : 1;
  const position = progress?.completed ? duration : progress?.position || 0;
  return <span className="episode-art">
    <span className="episode-number" aria-hidden="true">{String(number).padStart(2, '0')}</span>
    {image && <img key={image} className="episode-thumb" src={image} alt="" loading="lazy" onError={() => setFailedCount(count => count + 1)} />}
    {(live || position > 0) && <progress className="episode-watch-bar" max={duration} value={position} hidden={!position} aria-label="Tiến độ xem" />}
  </span>;
}

export function AudioError() {
  return <><Notice message="Không tải được chế độ xem." /><Button className="secondary" data-action="audio-retry">Thử lại</Button></>;
}

export function AudioPicker({ modes, selected, showEpisodes }) {
  let control;
  if (modes.length > 1) {
    control = <div className="audio-menu">
      <Pressable className="audio-toggle" data-action="disclosure" aria-expanded="false" aria-controls="audio-options">{selected || 'Chọn phiên bản'}<Icon name="down" /></Pressable>
      <div className="audio-options" id="audio-options" hidden>
        {modes.map(mode => <Pressable key={mode} className="row-button" data-action="audio-pick" data-mode={mode} aria-pressed={mode === selected}>{mode}<Icon name={showEpisodes ? (mode === selected ? 'check' : 'next') : 'play'} /></Pressable>)}
      </div>
    </div>;
  } else if (modes.length === 1 && showEpisodes && selected) {
    control = <span className="audio-selected"><Icon name="check" />{selected}</span>;
  } else if (modes.length === 1) {
    control = <Button className="primary audio-direct" data-action="audio-pick" data-mode={modes[0]}><Icon name={showEpisodes ? 'series' : 'play'} />{`${showEpisodes ? 'Chọn' : 'Xem'} ${modes[0]}`}</Button>;
  } else {
    control = <div><p>Chưa có phiên bản khả dụng.</p><Button className="secondary" data-action="audio-retry">Thử lại</Button></div>;
  }
  return <div className="audio-choice"><div className="audio-heading"><Icon name="audio" /><div>
    <strong>Phiên bản âm thanh</strong><small>{showEpisodes ? 'Chọn phiên bản để xem danh sách tập.' : 'Chọn phiên bản để xem ngay.'}</small>
  </div></div>{control}</div>;
}

export function SourcesPage({ name, sources = [], modes, selected, retryId, failed, trailerId }) {
  return <div className="page sources-page">
    <Button className="back" data-action="detail-back"><Icon name="back" />Chi tiết phim</Button>
    {failed ? <><p className="notice" role="alert">{typeof failed === 'string' ? failed : 'Không tải được nguồn phát. Hãy thử lại.'}</p><Button className="primary" data-action="streams" data-id={retryId}>Thử lại</Button></> : <>
      <header className="page-heading"><h1 className="page-title">{name}</h1><p className="page-subtitle">Chọn nguồn phát</p></header>
      {modes.length > 1 && <div className="actions" role="group" aria-label="Lọc theo phiên bản âm thanh">
        <Button className="secondary" data-action="audio-filter" data-mode="" aria-pressed="true">Tất cả</Button>
        {modes.map(mode => <Button key={mode} className="secondary" data-action="audio-filter" data-mode={mode} aria-pressed="false">{mode}</Button>)}
      </div>}
      {sources.length ? <div className="source-list">{sources.map(({ name, title, audio }, i) => <Pressable key={i} className="row-button" data-action="play" data-index={i} data-audio={audio}>
        <div className="source-label"><Icon name="source" /><div><strong>{name || `Nguồn ${i + 1}`}</strong>{title && <div className="source-description">{title}</div>}</div></div>
        <Icon name="play" />
      </Pressable>)}</div> : <Empty><p>{selected ? `Chưa có nguồn phát cho bản ${selected}.` : 'Phim này chưa có nguồn phát.'}</p>
        <Button className="primary" data-action="streams" data-id={retryId}>Thử lại</Button></Empty>}
    </>}
    {(failed || !sources.length) && <TrailerFallback trailerId={trailerId} />}
  </div>;
}

export function TrailerFallback({ trailerId, player = false, label = 'Xem trailer' }) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(trailerId || '')) return null;
  return <a id={player ? 'player-trailer' : undefined} hidden={player}
    className="secondary trailer-fallback" href={'https://www.youtube.com/watch?v=' + trailerId}
    target="_blank" rel="noopener noreferrer" data-action="external-trailer" data-id={trailerId}>{label}</a>;
}

export function LockLabel({ locked }) {
  return <><Icon name={locked ? 'unlock' : 'lock'} /><span>{locked ? 'Mở khóa' : 'Khóa'}</span></>;
}

export function PlayerPage({ title, source, series, trailerId }) {
  const heading = <div className="player-heading">
      <div><h1 className="page-title">{title}</h1><p className="page-subtitle" id="player-episode-title" hidden={!series} /></div>
      <p className="page-subtitle" id="player-source">{source}</p>
    </div>;
  return <div className={`page player-page${series ? ' series-player-page' : ''}`}>
    <PageBack />
    {!series && heading}
    <div className={`player-layout${series ? ' with-episodes' : ''}`}>
      <div className="player-main">
        <div className="player-wrap" id="player-wrap">
          <div className="touch-blocker-overlay" id="touch-blocker" />
          <Pressable className="web-overlay-lock-btn" id="web-overlay-lock" data-action="overlay-lock" aria-label="Khóa màn hình" aria-pressed="false">
            <span className="inline-content" id="lock-label"><LockLabel /></span>
          </Pressable>
        </div>
        {series && heading}
        <div className="player-toolbar">
          {series && <>
            <Button className="secondary" id="previous-episode" data-action="player-neighbor" data-index="-1"><Icon name="prev" />Tập trước</Button>
            <Button className="secondary" id="following-episode" data-action="player-neighbor" data-index="1">Tập sau<Icon name="next" /></Button>
          </>}
          <Button className="secondary player-source-button" data-action="open-sources" aria-haspopup="dialog" aria-label="Phiên bản và nguồn phát"><Icon name="audio" />{series ? 'Đổi nguồn' : 'Phiên bản / Nguồn phát'}</Button>
          <Button className="secondary" data-action="share-title">Chia sẻ</Button>
          <Button className="secondary" data-action="report">Báo lỗi</Button>
        </div>
        <p className="notice" id="player-status" role="status" hidden />
        <div className="actions player-actions">
          <Button className="primary" id="player-start" hidden><Icon name="play" />Bấm để phát</Button>
          <Button className="secondary" data-action="player-retry" id="player-retry" hidden>Thử lại</Button>
          <a className="secondary" id="player-external" target="_blank" rel="noopener noreferrer" hidden>Mở nguồn trong trình duyệt</a>
          <TrailerFallback trailerId={trailerId} player />
        </div>
      </div>
      {series && <aside className="player-sidebar" id="player-sidebar"><div id="player-episodes" /></aside>}
    </div>
    <dialog className="player-dialog" id="source-dialog" aria-labelledby="source-dialog-title">
      <div className="section-head"><h2 id="source-dialog-title">Nguồn phát</h2><Button className="secondary" data-action="close-player-dialog">Đóng</Button></div>
      <div id="player-source-options" />
    </dialog>
  </div>;
}

export function PlayerSources({ sources, selected, message }) {
  return <>
    {message && <p className="notice" role="status">{message}</p>}
    {sources.length > 0 && <div className="source-list">{sources.map((source, index) => (
      <Pressable key={index} className="row-button" data-action="player-source" data-index={index} aria-current={selected === index || undefined}>
        <span><strong>{source.name || `Nguồn ${index + 1}`}</strong><small>{source.audio}{selected === index ? ' · Đang phát' : ''}</small></span>
        <Icon name={selected === index ? 'check' : 'play'} />
      </Pressable>
    ))}</div>}
  </>;
}

export function NextEpisode({ title }) {
  return <><strong>Tiếp theo: {title}</strong><p className="next-countdown" role="status" />
    <div className="actions"><Button className="primary" id="next-now">Xem ngay</Button><Button className="secondary" id="next-cancel">Hủy tự chuyển</Button></div>
  </>;
}
