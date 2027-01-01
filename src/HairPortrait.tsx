const lengths=[
  'M26 47C12 19 29 6 48 8c22 0 32 16 22 40l-7 6H32Z',
  'M22 42C14 12 33 6 48 8c23-2 33 16 29 37l5 35Q48 90 14 80Z',
  'M23 41C19 16 31 7 48 8c29-1 31 20 29 41l8 57Q61 113 48 88 33 112 10 106Z',
];
const textures=[
  'M28 26C15 50 25 76 19 101c17 5 42 5 58 0-6-29 3-57-9-75-8-19-32-19-40 0Z',
  'M27 22C4 43 32 54 16 65S25 84 12 99c16 9 56 12 71-2-12-10 8-19-3-31S94 39 69 21C57 5 40 5 27 22Z',
  'M25 23C7 21 9 45 16 47c-16 2-12 21-2 23-13 5-6 22 4 21-2 18 21 16 30 10 7 10 27 10 31-2 13-5 13-19 4-24 13-6 10-23-1-28 11-12-1-27-12-25-10-18-36-18-45 1Z',
  'M17 25c-7-10 0-18 10-17 0-9 14-10 21-5 9-7 22-3 24 5 12-3 21 5 19 15 8 7 9 18 2 25 7 11-1 23-9 25-1 13-17 15-23 9-9 7-19 7-27 0-12 6-24-3-25-12-10-4-10-18-3-23-8-10-3-18 11-22Z',
];
export function HairPortrait({index,texture}:{index:number;texture:boolean}) {
  const cut=(texture?textures:lengths)[index];
  return <svg aria-hidden="true" viewBox="0 0 96 112" className="iq-portrait" focusable="false">
    <rect width="96" height="112" rx="10" fill="#eee6dc"/>
    <path d="M3 112v-5q3-19 34-25h22q31 6 34 25v5" fill="#365753"/>
    {cut&&<path d={cut} fill="#32241f"/>}
    {cut&&texture&&[19,25,71,78].map((x,i)=><path key={x} d={index===0?'M0 0q-7 23 0 61':index===1?'M0 0c-18 15 11 25 0 39s-6 17-2 22':'M0 0q-9-5-9 3t9 1q3-8-4-7m2 16q-9-5-9 3t9 1q3-8-4-7m2 16q-9-5-9 3t9 1q3-8-4-7m2 16q-9-5-9 3t9 1q3-8-4-7'} transform={`translate(${x} ${index===3?25+i%2*6:37+i%2*3})${index===3?' scale(.64)':''}`} stroke="#936c54" strokeWidth={index>1?1.8:1.3} fill="none"/>)}
    <path d="M40 63h16v21q-8 10-16 0Z" fill="#a96750"/>
    <path d="M28 41q0-16 20-17t20 17v14q-2 20-20 24-18-4-20-24Z" fill="#d89572"/>
    {cut?<path d={index===3&&texture?'M26 46l1-13q3-21 21-16 24-5 23 22l-5 7-1-13-7 3-8-8-8 10-9-3Z':'M25 41q-3-26 20-26 28-2 26 30l-7 5q-1-15-12-23-12 15-27 14Z'} fill="#32241f"/>:<path d="M20 26l55 58" stroke="#7a6357" opacity=".45" strokeWidth="2" strokeDasharray="3 4"/>}
    <path d="M34 49h5m18 0h5m-16 15q2 2 5 0" fill="none" stroke="#55382d" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>;
}
