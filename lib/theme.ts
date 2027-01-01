/**
 * 테마 저장 키. 레이아웃(서버)과 상단 바(브라우저)가 같은 값을 쓴다.
 * 'use client' 파일에서 내보내면 서버에서는 글자가 아니라 참조 객체가 되어, 새로고침 때 저장된 테마를 못 읽는다.
 */
export const THEME_KEY = 'saeroi-toss-theme';
