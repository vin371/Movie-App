import React from 'react';
import { Button, Icon, Pressable } from './web-controls';

function Brand() {
  return <a className="brand" href="#home" data-action="home" aria-label="CPMV Play · Trang chủ">
    <img className="brand-mark" src="/favicon.svg" width="38" height="38" alt="" />
    <span>CPMV <span className="brand-accent">Play</span></span>
  </a>;
}

const categories = [
  ['home', 'home', 'Khám phá'], ['new', 'new', 'Phim mới'],
  ['series', 'series', 'Phim bộ'], ['cinema', 'ticket', 'Chiếu rạp']
];

function DesktopSidebar() {
  return <aside className="sidebar">
    <Brand />
    <nav className="desktop-nav" aria-label="Điều hướng chính">
      <div className="nav-group">
        {categories.map(([view, icon, label]) => <Pressable key={view} data-view={view}><Icon name={icon} /><span>{label}</span></Pressable>)}
      </div>
      <div className="nav-group personal-nav">
        <Pressable data-view="library"><Icon name="bookmark" /><span>Tủ phim</span><span className="sidebar-count" data-library-count aria-hidden="true" hidden /></Pressable>
        <Pressable data-view="watched"><Icon name="history" /><span>Đã xem</span></Pressable>
      </div>
    </nav>
    <Pressable className="sidebar-backup" data-action="transfer" aria-haspopup="dialog"><Icon name="backup" />Sao lưu dữ liệu</Pressable>
  </aside>;
}

export function Shell() {
  return <>
  <DesktopSidebar />
  <header className="topbar">
    <div className="topbar-inner">
      <Brand />
      <form className="desktop-search" id="site-search" action="/web" role="search">
        <Icon name="search" />
        <input type="search" name="q" aria-label="Tìm tên phim" placeholder="Tìm tên phim…" autoComplete="off" maxLength={160} />
        <Pressable type="submit" className="search-submit">Tìm kiếm</Pressable>
      </form>
      <div className="header-actions">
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
    <Pressable className="nav-search" data-view="search"><span className="tab-icon"><Icon name="search" /></span>Tìm kiếm</Pressable>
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
    <Pressable className="row-button data-entry" data-action="transfer"><Icon name="backup" />Sao lưu dữ liệu</Pressable>
  </dialog>
  <dialog className="more-dialog data-dialog" id="data-dialog" aria-labelledby="data-title">
    <div className="more-heading">
      <h2 id="data-title">Sao lưu dữ liệu</h2>
      <Pressable className="icon-button" type="button" data-action="close-data" aria-label="Đóng"><Icon name="clear" /></Pressable>
    </div>
    <p>Sao chép dữ liệu ở app cũ. Mở mục này trong app mới, dán mã rồi chọn Khôi phục.</p>
    <textarea id="backup-code" rows="5" aria-label="Mã sao lưu" placeholder="Mã sao lưu" autoComplete="off" spellCheck="false"></textarea>
    <div className="actions">
      <Button className="secondary" type="button" data-action="copy-data">Sao chép dữ liệu</Button>
      <Button className="primary" type="button" data-action="restore-data">Khôi phục</Button>
    </div>
    <p id="backup-status" role="status" hidden></p>
  </dialog>
  <aside className="install-tip" id="install-tip" aria-labelledby="install-title" hidden>
    <strong id="install-title">Cài CPMV Play</strong>
    <p id="install-guide"></p>
    <Button className="secondary" id="install-close" type="button">Đã hiểu</Button>
  </aside>
  </>;
}
