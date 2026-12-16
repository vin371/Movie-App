import React from 'react';
import { Button, Icon, Pressable } from './web-controls';

function Brand() {
  return <a className="brand" href="#home" data-action="home" aria-label="CPMV Play · Trang chủ">
    <img className="brand-mark" src="/favicon.svg" width="38" height="38" alt="" />
    <span>CPMV <span className="brand-accent">Play</span></span>
  </a>;
}

const categories = [
  ['home', 'Khám phá'], ['series', 'Phim bộ'], ['movies', 'Phim lẻ'], ['cinema', 'Chiếu rạp']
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
          <Pressable className="icon-button" data-view="resume" aria-label="Xem tiếp"><Icon name="play" /><span className="utility-label">Xem tiếp</span></Pressable>
        </nav>
        <Pressable className="icon-button install-button" id="install-app" type="button" aria-label="Cài CPMV Play" title="Cài CPMV Play" hidden>
          <Icon name="install" /><span>Cài app</span>
        </Pressable>
      </div>
    </div>
  </header>
  <main id="app-content"></main>
  <div className="collection-feedback" id="collection-feedback" />
  <nav className="bottom-nav" aria-label="Điều hướng chính">
    <Pressable data-view="home"><span className="tab-icon"><Icon name="home" /></span>Khám phá</Pressable>
    <Pressable data-view="series"><span className="tab-icon"><Icon name="series" /></span>Phim bộ</Pressable>
    <Pressable data-view="search"><span className="tab-icon"><Icon name="search" /></span>Tìm kiếm</Pressable>
    <Pressable data-view="resume"><span className="tab-icon"><Icon name="play" /></span>Xem tiếp</Pressable>
    <Pressable data-view="library"><span className="tab-icon"><Icon name="bookmark" /><span className="library-count" data-library-count aria-hidden="true" hidden /></span>Tủ phim</Pressable>
  </nav>
  <aside className="install-tip" id="install-tip" aria-labelledby="install-title" hidden>
    <strong id="install-title">Cài CPMV Play</strong>
    <p id="install-guide"></p>
    <Button className="secondary" id="install-close" type="button">Đã hiểu</Button>
  </aside>
  </>;
}
