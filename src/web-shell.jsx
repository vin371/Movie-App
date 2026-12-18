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
          <Pressable type="button" className="header-search-action clear-search" data-action="search-clear" aria-label="Xóa tìm kiếm"><Icon name="clear" /></Pressable>
          <Pressable type="button" className="header-search-action voice-button" data-action="voice-search" aria-label="Tìm phim bằng giọng nói" aria-pressed="false">
            <span className="inline-content" data-voice-icon><Icon name="mic" /></span>
          </Pressable>
        </form>
        <nav className="account-nav" aria-label="Cá nhân">
          <Pressable className="icon-button" data-view="library" aria-label="Tủ phim" title="Tủ phim">
            <Icon name="bookmark" /><span className="utility-label">Tủ phim</span><span className="library-count" data-library-count aria-hidden="true" hidden />
          </Pressable>
          <Pressable className="icon-button" data-view="resume" aria-label="Xem tiếp"><Icon name="play" /><span className="utility-label">Xem tiếp</span></Pressable>
        </nav>
      </div>
    </div>
  </header>
  <main id="app-content"></main>
  <footer className="site-footer" aria-label="Thông tin CPMV Play">
    <div className="site-footer-inner">
      <p className="footer-intro"><strong className="footer-brand">CPMV Play</strong> giúp bạn tìm phim, lưu phim yêu thích và xem tiếp từ chỗ đã dừng.</p>
      <nav aria-label="Thông tin và trợ giúp">
        <Pressable data-view="about">Giới thiệu</Pressable>
        <Pressable data-view="help">Trợ giúp</Pressable>
      </nav>
    </div>
  </footer>
  <div className="collection-feedback" id="collection-feedback" />
  <nav className="bottom-nav" aria-label="Điều hướng chính">
    <Pressable data-view="home"><span className="tab-icon"><Icon name="home" /></span>Khám phá</Pressable>
    <Pressable data-view="series"><span className="tab-icon"><Icon name="series" /></span>Phim bộ</Pressable>
    <Pressable data-view="search"><span className="tab-icon"><Icon name="search" /></span>Tìm kiếm</Pressable>
    <Pressable data-view="resume"><span className="tab-icon"><Icon name="play" /></span>Xem tiếp</Pressable>
    <Pressable data-view="library"><span className="tab-icon"><Icon name="bookmark" /><span className="library-count" data-library-count aria-hidden="true" hidden /></span>Tủ phim</Pressable>
    <Pressable data-view="more"><span className="tab-icon"><Icon name="more" /></span>Thêm</Pressable>
  </nav>
  <dialog className="player-dialog support-dialog" id="support-dialog" aria-labelledby="support-title">
    <div className="section-head"><h2 id="support-title">CPMV Play</h2><Button className="secondary" data-action="close-player-dialog">Đóng</Button></div>
    <p id="support-description"></p>
    <textarea id="support-text" rows="7" readOnly aria-labelledby="support-title" />
    <div className="actions">
      <Button className="primary" data-action="copy-support">Sao chép</Button>
    </div>
    <p role="status" id="support-feedback"></p>
  </dialog>
  <dialog className="player-dialog support-dialog" id="report-dialog" aria-labelledby="report-title" aria-describedby="report-message">
    <div className="section-head"><h2 id="report-title">Báo lỗi</h2><Button className="secondary" data-action="close-player-dialog">Đóng</Button></div>
    <p id="report-message">Nếu có thắc mắc hoặc gặp lỗi, vui lòng gửi email đến <strong>hotro.cpmvplay@example.com</strong> (địa chỉ mẫu).</p>
  </dialog>
  </>;
}
