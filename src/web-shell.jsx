import React from 'react';
import { Button, Icon, Pressable } from './web-controls';

function Brand() {
  return <a className="brand" href="#home" data-action="home" aria-label="CPMV Play · Trang chủ">
    <img className="brand-mark" src="/favicon.svg" width="38" height="38" alt="" />
    <span>CPMV <span className="brand-accent">Play</span></span>
  </a>;
}

const categories = [
  ['home', 'Khám phá'], ['new', 'Phim mới'], ['series', 'Phim bộ'], ['cinema', 'Chiếu rạp']
];

function CategoryNav() {
  return <nav className="desktop-nav" aria-label="Danh mục phim">
    {categories.map(([view, label]) => <Pressable key={view} data-view={view}>{label}</Pressable>)}
  </nav>;
}

export function Shell() {
  return <>
  <header className="topbar">
    <div className="topbar-inner">
      <Brand />
      <CategoryNav />
      <div className="header-actions">
        <form className="desktop-search" id="site-search" action="/web" role="search">
          <Pressable type="submit" className="search-submit" aria-label="Tìm phim"><Icon name="search" /></Pressable>
          <input type="search" name="q" aria-label="Tìm tên phim" placeholder="Tìm phim…" autoComplete="off" maxLength={160} />
        </form>
        <nav className="account-nav" aria-label="Cá nhân">
          <Pressable className="icon-button" data-view="library" aria-label="Tủ phim" title="Tủ phim">
            <Icon name="bookmark" /><span className="utility-label">Tủ phim</span><span className="library-count" data-library-count aria-hidden="true" hidden />
          </Pressable>
          <Pressable className="icon-button" data-view="watched" aria-label="Đã xem" title="Đã xem"><Icon name="history" /></Pressable>
        </nav>
        <Pressable className="icon-button install-button" id="install-app" type="button" aria-label="Cài CPMV Play" title="Cài CPMV Play" hidden>
          <Icon name="install" /><span>Cài app</span>
        </Pressable>
      </div>
    </div>
  </header>
  <main id="app-content"></main>
  <nav className="bottom-nav" aria-label="Điều hướng chính">
    <Pressable data-view="home"><span className="tab-icon"><Icon name="home" /></span>Khám phá</Pressable>
    <Pressable data-view="new"><span className="tab-icon"><Icon name="new" /></span>Phim mới</Pressable>
    <Pressable data-view="search"><span className="tab-icon"><Icon name="search" /></span>Tìm kiếm</Pressable>
    <Pressable data-view="library"><span className="tab-icon"><Icon name="bookmark" /><span className="library-count" data-library-count aria-hidden="true" hidden /></span>Tủ phim</Pressable>
    <Pressable data-action="more" aria-haspopup="dialog"><span className="tab-icon"><Icon name="more" /></span>Thêm</Pressable>
  </nav>
  <dialog className="more-dialog" id="more-dialog" aria-labelledby="more-title">
    <div className="more-heading">
      <h2 id="more-title">Danh mục</h2>
      <Pressable className="icon-button" type="button" data-action="close-more" aria-label="Đóng"><Icon name="clear" /></Pressable>
    </div>
    <nav className="more-tabs" aria-label="Danh mục khác">
      <Pressable className="row-button" data-view="series"><Icon name="series" />Phim bộ</Pressable>
      <Pressable className="row-button" data-view="cinema"><Icon name="ticket" />Chiếu rạp</Pressable>
      <Pressable className="row-button" data-view="watched"><Icon name="history" />Đã xem</Pressable>
    </nav>
  </dialog>
  <aside className="install-tip" id="install-tip" aria-labelledby="install-title" hidden>
    <strong id="install-title">Cài CPMV Play</strong>
    <p id="install-guide"></p>
    <Button className="secondary" id="install-close" type="button">Đã hiểu</Button>
  </aside>
  </>;
}
