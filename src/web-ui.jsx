import React, { useState, useSyncExternalStore } from 'react';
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
  return <><Icon name={saved ? 'check' : 'bookmark'} />{saved ? 'Đã lưu' : 'Lưu vào tủ phim'}</>;
}

function LibraryButton({ movie }) {
  const saved = useSyncExternalStore(subscribeLibrary, () => libraryIds, () => emptyLibrary).has(movie.id);
  return <Button className="secondary" data-action="library-toggle" aria-pressed={saved} data-id={movie.id}>
    <span className="inline-content" id="library-label"><LibraryLabel saved={saved} /></span>
  </Button>;
}

function Poster({ src, className = 'poster', lazy = false }) {
  return src ? <img className={className} src={src} alt="" loading={lazy ? 'lazy' : undefined} decoding={lazy ? 'async' : undefined} />
    : <div className={className} />;
}

function MovieCard({ item, eager }) {
  return <Pressable className="card" data-action="detail" data-id={item.id} data-type={item.type || 'movie'}>
    <div className="poster-frame">
      <Poster src={item.poster || item.background} lazy={!eager} />
      <span className="card-play"><Icon name="play" /></span>
    </div>
    <div className="card-body">
      <div className="card-title">{item.name}</div>
      <div className="card-info">{item.latestEpisode || item.releaseInfo || item.year || (item.type === 'series' ? 'Phim bộ' : 'Phim lẻ')}</div>
    </div>
  </Pressable>;
}

function MovieGrid({ items, className = 'grid', eagerCount = 0 }) {
  return <div className={className}>{items.map((item, index) => <MovieCard key={item.id} item={item} eager={index < eagerCount} />)}</div>;
}

function BrowseAll({ view, label }) {
  return <Pressable className="browse-link" data-view={view} aria-label={label}>Xem tất cả <Icon name="next" /></Pressable>;
}

function MovieRail({ id, title, items, view, eagerCount }) {
  if (!items.length) return null;
  return <section id={id} className="movie-shelf" aria-label={title}>
    <div className="section-head"><h2>{title}</h2>
      {view ? <BrowseAll view={view} label={`Xem tất cả ${title.toLowerCase()}`} /> : items.length > 6 && <div className="section-controls">
        <Pressable className="icon-button" data-action="rail" data-id={id} data-index="-1" aria-label="Phim trước"><Icon name="prev" /></Pressable>
        <Pressable className="icon-button" data-action="rail" data-id={id} data-index="1" aria-label="Phim tiếp theo"><Icon name="next" /></Pressable>
      </div>}
    </div>
    <MovieGrid items={items} className="rail" eagerCount={eagerCount} />
  </section>;
}

function CinemaShelf({ items }) {
  if (!items.length) return null;
  return <section className="cinema-shelf" aria-labelledby="cinema-title">
    <div className="section-head"><h2 id="cinema-title">Phim chiếu rạp</h2><BrowseAll view="cinema" label="Xem tất cả phim chiếu rạp" /></div>
    <div className="cinema-grid">{items.slice(0, 3).map(item => <Pressable key={item.id} className="cinema-card" data-action="detail" data-id={item.id} data-type={item.type || 'movie'}>
      <Poster src={item.background || item.poster} className="cinema-art" lazy />
      <span className="cinema-meta"><strong>{item.name}</strong><small>{item.releaseInfo || item.year}</small></span>
      <span className="cinema-play"><Icon name="play" /></span>
    </Pressable>)}</div>
  </section>;
}

function Progress({ entry }) {
  return entry.duration > 0 && <progress className="watch-progress" max={entry.duration} value={entry.position || 0}
    aria-label="Tiến độ xem" />;
}

export function ContinueShelf({ entries, page = false }) {
  if (!entries.length && !page) return null;
  return <section className={page ? 'page continue-page' : 'continue-shelf'}>
    <div className="section-head">
      {page ? <h1 className="page-title">Xem tiếp</h1> : <h2>Xem tiếp</h2>}
      <BrowseAll view={page ? 'watched' : 'resume'} label={page ? 'Lịch sử xem' : 'Tất cả'} />
    </div>
    {entries.length ? <div className="continue-list">{entries.map(entry => (
      <div key={entry.movie.id} className="continue-item">
        <Pressable className="continue-card" data-action="resume" data-type={entry.movie.type} data-id={entry.movie.id}>
          <Poster src={entry.movie.background || entry.movie.poster} lazy />
          <span><strong>{entry.movie.name}</strong><small>{entry.episodeTitle || (entry.movie.type === 'series' ? 'Tập gần nhất' : 'Phim lẻ')}
            {entry.duration > entry.position && entry.position > 0 ? ` · Còn ${Math.ceil((entry.duration - entry.position) / 60)} phút` : ''}</small>
            <Progress entry={entry} />
          </span>
        </Pressable>
        {page && <Pressable className="icon-button" data-action="dismiss-resume" data-id={entry.movie.id} aria-label={`Bỏ ${entry.movie.name} khỏi Xem tiếp`}><Icon name="clear" /></Pressable>}
      </div>
    ))}</div> : <Empty><p>Phim đang xem sẽ xuất hiện ở đây.</p><BrowseAll view="home" label="Khám phá phim" /></Empty>}
  </section>;
}

export function Home({ movie, featured, movies, shows, cinema, entries }) {
  return <>
    {movie && <section className="hero" aria-label="Phim nổi bật">
      {(movie.background || movie.poster) && <img className="hero-image" src={movie.background || movie.poster} alt="" fetchpriority="high" />}
      <div className="hero-inner"><div className="hero-content">
        <h1>{movie.name}</h1>
        <div className="meta-line"><span>{movie.type === 'series' ? 'Phim bộ' : 'Phim lẻ'}</span><span>{movie.year || movie.releaseInfo}</span></div>
        {movie.description && <p className="hero-copy">{movie.description}</p>}
        <div className="actions">
          <Button className="primary" data-action="detail" data-id={movie.id} data-type={movie.type || 'movie'}><Icon name="play" />Xem phim</Button>
          <LibraryButton movie={movie} />
        </div>
      </div></div>
    </section>}
    <div className="home-content">
      <ContinueShelf entries={entries} />
      <nav className="home-categories" aria-label="Khám phá danh mục">
        {[['new', 'Phim mới'], ['movies', 'Phim lẻ'], ['cinema', 'Chiếu rạp'], ['series', 'Thể loại']].map(([view, name]) =>
          <Button key={view} className="secondary" data-view={view}>{name}</Button>)}
      </nav>
      <MovieRail id="shows" title={shows.some(item => item.latestEpisode) ? 'Phim bộ mới có tập' : 'Phim bộ mới cập nhật'} items={(shows.some(item => item.latestEpisode) ? shows.filter(item => item.latestEpisode) : shows).slice(0, 12)} view="series" eagerCount={3} />
      <MovieRail id="latest" title="Phim mới cập nhật" items={featured} view="new" />
      <MovieRail id="movies" title="Phim lẻ" items={movies} view="movies" />
      <CinemaShelf items={cinema} />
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

const seriesFields = [
  ['status', 'Tiến độ', item => {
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

export function SeriesPage({ items, filters, updateFilters, following, more }) {
  const [current, setCurrent] = useState(filters);
  const change = (key, value) => {
    const next = { ...current, [key]: value };
    updateFilters(next);
    setCurrent(next);
  };
  const filtered = items.filter(item => (!current.feed || (current.feed === 'following'
    ? following.has(item.id) : /\d/.test(item.latestEpisode || ''))) &&
    seriesFields.every(([key, , read]) => !current[key] || filterValues(read, item).includes(current[key])));
  return <div className="page catalog-page">
    <header className="page-heading"><h1 className="page-title">Phim bộ</h1></header>
    <div className="filter-bar" role="group" aria-label="Danh mục phim bộ">
      {[['', 'Tất cả'], ['following', 'Đang theo dõi'], ['episodes', 'Mới có tập']].map(([value, title]) =>
        <Button key={value} className="secondary" aria-pressed={(current.feed || '') === value} onPress={() => change('feed', value)}>{title}</Button>)}
    </div>
    <div className="filter-bar">
      {seriesFields.map(([key, label, read]) => {
        const values = [...new Set(items.flatMap(item => filterValues(read, item)))].sort((a, b) => key === 'year' ? Number(b) - Number(a) : a.localeCompare(b, 'vi'));
        if (!values.length) return null;
        return <label key={key}>{label}<select value={current[key] || ''} onChange={event => change(key, event.target.value)}>
          <option value="">Tất cả</option>{values.map(value => <option key={value}>{value}</option>)}
        </select></label>;
      })}
    </div>
    {filtered.length ? <MovieGrid items={filtered} /> : <Empty>Chưa có phim phù hợp.</Empty>}
    {more && current.feed !== 'following' && <div className="catalog-more"><Button className="secondary" data-action="series-more">Tải thêm phim</Button></div>}
    <p id="catalog-message" role="status" />
  </div>;
}

export function LibraryPage({ items, following }) {
  const [tab, setTab] = useState('saved');
  const list = tab === 'saved' ? items : following;
  return <div className="page catalog-page">
    <h1 className="page-title">Tủ phim</h1>
    <div className="filter-bar" role="group" aria-label="Tủ phim">
      {[['saved', 'Đã lưu'], ['following', 'Đang theo dõi']].map(([value, label]) =>
        <Button key={value} className="secondary" aria-pressed={tab === value} onPress={() => setTab(value)}>{label}</Button>)}
    </div>
    {list.length ? <MovieGrid items={list} /> : <Empty>{tab === 'saved' ? 'Phim bạn lưu sẽ xuất hiện ở đây.' : 'Chọn Theo dõi ở trang chi tiết phim bộ.'}</Empty>}
  </div>;
}

export function SearchPage({ query }) {
  return <div className="page search-page"><header className="page-heading"><h1 className="page-title">Tìm kiếm</h1>
    <div className="search-control" role="search">
      <Icon name="search" />
      <input type="search" className="search-input" id="search-box" aria-label="Tên phim" placeholder="Nhập tên phim…" autoComplete="off" maxLength={160} defaultValue={query} />
      <Pressable className="icon-button clear-search" data-action="search-clear" aria-label="Xóa tìm kiếm"><Icon name="clear" /></Pressable>
      <Pressable className="icon-button voice-button" data-action="voice-search" aria-label="Tìm phim bằng giọng nói" aria-pressed="false">
        <span className="inline-content" id="voice-icon"><Icon name="mic" /></span>
      </Pressable>
    </div>
    <p className="voice-status" id="voice-status" role="status" hidden /></header>
    <div id="search-results" />
  </div>;
}

export function SearchResults({ items, suggestion }) {
  const [type, setType] = useState('');
  const filtered = type ? items.filter(item => (item.type || 'movie') === type) : items;
  return <>
    <div className="filter-bar" role="group" aria-label="Loại phim">{[['', 'Tất cả'], ['series', 'Phim bộ'], ['movie', 'Phim lẻ']].map(([value, label]) => <Button key={value} className="secondary" aria-pressed={type === value} onPress={() => setType(value)}>{label}</Button>)}</div>
    {suggestion && <div className="search-suggestion"><span>Có thể bạn muốn tìm</span>
      <Pressable className="suggestion-title" data-action="search-suggestion" data-query={suggestion}>{suggestion}</Pressable>
    </div>}
    <p className="search-count" role="status">{filtered.length} kết quả</p>{filtered.length ? <MovieGrid items={filtered} className="grid search-results-grid" /> : <Empty>Không có phim thuộc loại này.</Empty>}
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

export function MovieDetail({ movie, showEpisodes, resumeTitle, following }) {
  return <div className="page detail-page">
    <Button className="back" data-action="back"><Icon name="back" />Quay lại</Button>
    <div className="detail">
      {movie.background && <img className="detail-backdrop" src={movie.background} alt="" />}
      <Poster src={movie.poster || movie.background} className="detail-poster" />
      <div className="detail-heading"><div className="eyebrow">{movie.type === 'series' ? 'Phim bộ' : 'Phim lẻ'}</div><h1>{movie.name}</h1>
        <div className="meta-line">
          {(movie.releaseInfo || movie.year) && <span className="meta-tag">{movie.releaseInfo || movie.year}</span>}
          {movie.runtime && <span>{movie.runtime}</span>}
        </div>
      </div>
      <div className="actions">
        <Button className="primary" data-action="start-detail"><Icon name="play" />{resumeTitle || (showEpisodes ? 'Xem từ tập 1' : 'Xem phim')}</Button>
        <LibraryButton movie={movie} />
        {movie.type === 'series' && <Button className="secondary" data-action="follow-toggle" data-id={movie.id} aria-pressed={following}>{following ? 'Đang theo dõi' : 'Theo dõi'}</Button>}
      </div>
    </div>
    <div className="detail-sections">
      <div className="detail-playback">
        {showEpisodes && <section id="episode-browser" />}
        <section id="audio-picker" />
        {movie.description && <section className="synopsis">
          <Pressable className="synopsis-toggle" data-action="disclosure" aria-expanded="true" aria-controls="synopsis-text">Nội dung <Icon name="down" /></Pressable>
          <p className="description" id="synopsis-text">{movie.description}</p>
        </section>}
      </div>
      <section className="movie-facts" id="movie-facts" />
    </div>
  </div>;
}

export function Notice({ message }) {
  return <p className="notice">{message}</p>;
}

export function EpisodePicker({ videos, last, selected, pages, page, onJump, player, seasons, season, onSeason, progress }) {
  const start = page * 25;
  const title = player ? 'Danh sách tập' : 'Chọn tập phim';
  return <div className="episode-panel">
    <div className="section-head" tabIndex={-1}><h2>{title}</h2><small>{videos.length} tập</small></div>
    {!player && selected >= 0 && <Button className="secondary" data-action="streams" data-id={last}><Icon name="play" /> Xem tiếp: {videos[selected].title || `Tập ${selected + 1}`}</Button>}
    <div className="episode-tools">
      {seasons.length > 1 && <label className="season-select">Mùa
        <select value={season} onChange={onSeason}>{seasons.map(value => <option key={value} value={value}>{value}</option>)}</select>
      </label>}
      <form onSubmit={onJump}>
        <label>Đến tập <input name="episode-number" type="number" inputMode="numeric" min="1" max={Math.max(videos.length, Number(videos[videos.length - 1]?.episode) || 0)} required /></label>
        <Button className="secondary" type="submit">Đi</Button>
      </form>
    </div>
    {pages > 1 && <div className="episode-ranges" aria-label="Khoảng tập">
      {Array.from({ length: pages }, (_, i) => <Button key={i} className="secondary" data-action={player ? 'player-range' : 'episode-range'} data-index={i} aria-pressed={i === page}>{i * 25 + 1}–{Math.min((i + 1) * 25, videos.length)}</Button>)}
    </div>}
    <div className={player ? 'episode-list' : 'episode-grid'}>{videos.slice(start, start + 25).map((video, index) => {
      const active = video.id === last;
      const saved = progress?.[video.id];
      const number = video.episode || String(video.title || '').match(/\d+/)?.[0] || start + index + 1;
      return <Pressable key={video.id} className={`episode-chip${active ? ' is-current' : ''}`} data-action={player ? 'player-episode' : 'streams'} data-id={video.id} aria-current={active || undefined}>
        {player ? <><strong>{video.title || `Tập ${number}`}</strong>
          {active || saved ? <small>{active ? 'Đang phát' : saved.completed ? 'Đã xem' : 'Xem dở'}</small> : null}
          {saved && <Progress entry={saved} />}
        </> : <><small>Tập</small><span>{number}</span>{active && <small>Đã mở</small>}</>}
      </Pressable>;
    })}</div>
  </div>;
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

export function SourcesPage({ name, sources = [], modes, selected, retryId, failed }) {
  return <div className="page sources-page">
    <Button className="back" data-action="detail-back"><Icon name="back" />Chi tiết phim</Button>
    {failed ? <><p className="notice" role="alert">Không tải được nguồn phát. Kiểm tra kết nối rồi thử lại.</p><Button className="primary" data-action="streams" data-id={retryId}>Thử lại</Button></> : <>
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
  </div>;
}

export function LockLabel({ locked }) {
  return <><Icon name={locked ? 'unlock' : 'lock'} /><span>{locked ? 'Mở khóa' : 'Khóa'}</span></>;
}

export function PlayerPage({ title, source, series }) {
  return <div className="page player-page">
    <Button className="back" data-action="back"><Icon name="back" />Quay lại</Button>
    <div className="player-heading">
      <div><h1 className="page-title">{title}</h1><p className="page-subtitle" id="player-episode-title" hidden={!series} /></div>
      <p className="page-subtitle" id="player-source">{source}</p>
    </div>
    <div className={`player-layout${series ? ' with-episodes' : ''}`}>
      <div className="player-main">
        <div className="player-wrap" id="player-wrap">
          <div className="touch-blocker-overlay" id="touch-blocker" />
          <Pressable className="web-overlay-lock-btn" id="web-overlay-lock" data-action="overlay-lock" aria-label="Khóa màn hình" aria-pressed="false">
            <span className="inline-content" id="lock-label"><LockLabel /></span>
          </Pressable>
        </div>
        <div className="player-toolbar">
          {series && <>
            <Button className="secondary" id="previous-episode" data-action="player-neighbor" data-index="-1"><Icon name="prev" />Tập trước</Button>
            <Button className="secondary mobile-episode-button" data-action="open-episodes" aria-haspopup="dialog">Danh sách tập</Button>
            <Button className="secondary" id="following-episode" data-action="player-neighbor" data-index="1">Tập sau<Icon name="next" /></Button>
          </>}
          <Button className="secondary player-source-button" data-action="open-sources" aria-haspopup="dialog"><Icon name="audio" />Phiên bản / Nguồn phát</Button>
        </div>
        <p className="notice" id="player-status" role="status" hidden />
        <div className="actions player-actions">
          <Button className="primary" id="player-start" hidden><Icon name="play" />Bấm để phát</Button>
          <Button className="secondary" data-action="player-retry" id="player-retry" hidden>Thử lại</Button>
          <a className="secondary" id="player-external" target="_blank" rel="noopener noreferrer" hidden>Mở nguồn trong trình duyệt</a>
        </div>
      </div>
      {series && <aside className="player-sidebar" id="player-sidebar"><div id="player-episodes" /></aside>}
    </div>
    {series && <dialog className="player-dialog" id="episode-dialog" aria-label="Danh sách tập">
      <div className="dialog-tools"><Button className="secondary" data-action="close-player-dialog">Đóng</Button></div>
    </dialog>}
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
