// NatureCare V3 artwork. The SVG groups are the animation targets in orders.css and chat.css.
import React from "react";
import { I } from "../v3/I";

const paths: Record<string, string> = {
    parcel:'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10m-4.5-17L17 10v4',
    van:'M21 5H8v12h8m4 0h1V5M8 9H5l-3 4v4h1m4 0h1M2 13h6M3 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0Zm13 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
    route:'M4 20h8a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h4M16 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM4 18v4',
    calendar:'M6 4h12a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM8 2v4m8-4v4M3 9h18M8 15l3 2 5-5',
    play:'M8 6q0-2 2-1l9 6q1.5 1 0 2l-9 6q-2 1-2-1ZM22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z',
    replay:'M4 11a8.5 8.5 0 1 1 3 8M3 5v7h7',
    receipt:'M5 22V2l3 2 4-2 4 2 3-2v20l-3-2-4 2-4-2ZM9 9h6m-6 4h6'
  };

export function Art({ name, size = 20 }: { name: string; size?: number }) {
  return paths[name]
    ? <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
    : <I name={name} size={size} />;
}

export function CartIcon({ open, count }: { open?: () => void; count?: number }) {
  return open ? <button className="ico light" onClick={open} aria-label={count ? "السلة، " + count.toLocaleString("ar-EG") + " قطعة" : "السلة"}>
    <I name="bag" size={23} />{!!count && <i className="badge">{count.toLocaleString("ar-EG")}</i>}
  </button> : null;
}

export const Parcel = () => (
  <svg className="ord-picture" viewBox="0 0 304 192" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
  <defs>
   <radialGradient id="ordHalo"><stop offset="0" stopColor="#e0f1d8"/><stop offset="1" stopColor="#e9f4e3" stopOpacity="0"/></radialGradient>
   <linearGradient id="ordRight" x2="0.35" y2="1"><stop stopColor="#3d9564"/><stop offset="1" stopColor="#0b5032"/></linearGradient>
   <linearGradient id="ordLeft" x1="0" y1="0" x2="0.7" y2="1"><stop stopColor="#67af7f"/><stop offset="1" stopColor="#207249"/></linearGradient>
   <linearGradient id="ordFlap" x1="0" y1="0" x2="0.8" y2="1"><stop stopColor="#e3f3cc"/><stop offset="1" stopColor="#89bf84"/></linearGradient>
   <linearGradient id="ordGold" x2=".8" y2="1"><stop stopColor="#fff5c3"/><stop offset=".58" stopColor="#e9bc6c"/><stop offset="1" stopColor="#ac6b25"/></linearGradient>
   <linearGradient id="ordPaper" x2=".36" y2="1"><stop stopColor="#fff"/><stop offset=".8" stopColor="#fafdf5"/><stop offset="1" stopColor="#d1e4cb"/></linearGradient>
   <radialGradient id="ordShadow"><stop stopColor="#105932" stopOpacity=".21"/><stop offset="1" stopColor="#105932" stopOpacity="0"/></radialGradient>
  </defs>
  <ellipse cx="149" cy="111" rx="149" ry="104" fill="url(#ordHalo)"/>
  <ellipse cx="155" cy="169" rx="108" ry="16" fill="url(#ordShadow)"/>
  <path className="ord-journey" d="M92 154C47 154 12 130 40 112S76 85 51 71S24 43 63 42M176 145C267 160 296 121 254 109S224 85 246 69" fill="none" stroke="#73a788" strokeWidth="1.6" strokeDasharray="3 6" strokeLinecap="round"/>
  <g className="ord-pin" transform="translate(246 69)"><path d="M0 0C-4-4-13-14-13-22a13 13 0 0 1 26 0C13-14 4-4 0 0Z" fill="url(#ordGold)"/><circle cy="-22" r="5" fill="#fffff8"/></g>
  <path d="m88 92 64-24 64 24-64 25Z" fill="#104528"/>
  <path d="m88 92-13-19 63-24 14 19ZM152 68l14-19 63 24-13 19Z" fill="url(#ordFlap)"/>
  <g className="ord-letter">
    <g transform="rotate(-8 152 67)">
      <path d="M116 22q0-7 7-7h59q7 0 7 7v97h-73Z" fill="#d2dfc1"/>
      <path d="M113 20q0-7 7-7h59q7 0 7 7v97h-73Z" fill="url(#ordPaper)" stroke="#dcebd7"/>
      <image x="136" y="21" width="27" height="27" href="/v3/logo0.webp"/>
      <path d="M124 58h30m-30 12h38m-38 12h24" stroke="#c3d9bd" strokeWidth="4" strokeLinecap="round"/>
      <path className="ord-ink" d="m168 55 3 3 6-7m-9 17 3 3 6-7m-9 17 3 3 6-7" stroke="#217347" strokeWidth="2.7" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    </g>
  </g>
  <g className="ord-sprig">
    <path d="M99 117Q59 107 60 81q32 1 39 36" fill="url(#ordLeft)"/><path d="M86 100Q84 73 99 65q10 20-13 35" fill="url(#ordFlap)"/>
    <path d="M194 110q5-42 26-51 8 25-26 51" fill="url(#ordLeft)"/>
  </g>
  <path d="M88 92l64 25v57l-59-22q-5-2-5-8Z" fill="url(#ordLeft)"/>
  <path d="M152 117l64-25v52q0 6-5 8l-59 22Z" fill="url(#ordRight)"/>
  <path d="m111 101.5 13 5v57l-13-5Zm69 4.5 13-5v57l-13 5Z" fill="url(#ordGold)"/>
  <path d="m88 92 64 25-9 23-63-25ZM152 117l64-25 10 22-64 26Z" fill="#0c442d" opacity=".17"/>
  <path d="M88 92l64 25-14 19-64-25ZM152 117l64-25 16 19-64 25Z" fill="url(#ordFlap)" stroke="#e1edcb" strokeWidth="1" strokeLinejoin="round"/>
  <path d="m111 101 13 5-14 19-13-5Zm69 5 13-5 16 19-13 5Z" fill="#ffe5a0"/>
  <path className="ord-glisten" d="M75 26q0 11-10 11 10 0 10 11 0-11 10-11-10 0-10-11ZM207 22q0 8-7 8 7 0 7 8 0-8 7-8-7 0-7-8ZM247 129q0 8-8 8 8 0 8 8 0-8 8-8-8 0-8-8Z" fill="#d7a646"/>
  </svg>
);

export const ChatArt = () => (
  <div className="ncm-art" aria-hidden="true"><svg viewBox="0 0 188 130" fill="none"><defs><linearGradient id="ncm-jade" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#348156"/><stop offset="1" stopColor="#074126"/></linearGradient><linearGradient id="ncm-rim" x1="0" x2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#edfae6"/></linearGradient></defs>
      <ellipse cx="93" cy="114" rx="60" ry="6" fill="#146340" opacity=".055"/>
      <g className="ncm-art-a"><path d="M89 23h39c16 0 25 10 25 25v15c0 25 6 28 6 28l-22-5H90c-16 0-25-10-25-25V48c0-15 9-25 24-25" fill="url(#ncm-jade)"/>
      <g fill="#fffdf3"><circle cx="102" cy="49" r="3.6"/><circle cx="116" cy="49" r="3.6"/><circle cx="130" cy="49" r="3.6"/></g></g>
      <g className="ncm-art-b"><path d="M61 49h32c15 0 24 9 24 23v10c0 14-9 23-24 23H56l-21 6s5-6 5-23V72c0-14 8-23 21-23" fill="url(#ncm-rim)" stroke="#d4e4cc"/>
      <path d="M63 91c6-11 15-19 25-23M65 85C59 63 83 67 95 59c3 23-10 33-30 26" stroke="#347645" strokeWidth="2" fill="#c6e8ac" strokeLinecap="round" strokeLinejoin="round"/></g>
      <path className="ncm-glint" fill="#db9f43" d="M39 17q0 12 11 12-11 0-11 12 0-12-11-12 11 0 11-12m123 79q0 7 7 7-7 0-7 7 0-7-7-7 7 0 7-7"/><circle cx="23" cy="69" r="3" fill="#a2c891"/><circle cx="161" cy="21" r="2" fill="#db9f43"/></svg></div>
);
