/* =========================================================================
 * touch-mode.js — "손가락으로 하는 기기인가" 를 한 번만 판정한다
 *
 * 가장 먼저 실린다. <html> 에 touch 표시를 붙여 두면 touch.css 가 첫 화면부터
 * 폰 배치로 그린다(컴퓨터용 설명이 잠깐 보였다 바뀌지 않게).
 * input.js·pilot-hud.js·story-app.js 는 여기서 정한 L.isTouch 만 본다.
 * ========================================================================= */
(function (L) {
  'use strict';

  L.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  document.documentElement.classList.toggle('touch', L.isTouch);
})(window.LEGO = window.LEGO || {});
