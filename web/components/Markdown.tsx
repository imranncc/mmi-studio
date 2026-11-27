import {Fragment} from 'react';
import type {ReactElement} from 'react';
function inline(s:string):ReactElement[]{
 return s.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)]*\))/g).map((p,i)=>{
  if(p.startsWith('**'))return <strong key={i}>{p.slice(2,-2)}</strong>;
  if(p.startsWith('*')&&!p.startsWith('**'))return <em key={i}>{p.slice(1,-1)}</em>;
  if(p.startsWith('`'))return <code key={i}>{p.slice(1,-1)}</code>;
  const m=p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);if(m){const href=m[2].replace(/^<|>$/g,'');return /^https:\/\//.test(href)?<a key={i} href={href} target="_blank" rel="noreferrer">{m[1]}</a>:<span key={i}>{m[1]}</span>;}
  return <Fragment key={i}>{p}</Fragment>;
 });
}
export default function Markdown({text}:{text:string}){
 const lines=String(text||'').split('\n');const out:ReactElement[]=[];let i=0;
 while(i<lines.length){const l=lines[i];if(!l.trim()||/^<\/?(?:details|summary)>/.test(l)){i++;continue;}
  if(l.startsWith('|')&&lines[i+1]?.match(/^\|[\s:|-]+\|$/)){const rows=[];while(lines[i]?.startsWith('|')){rows.push(lines[i].split('|').slice(1,-1));i++;}out.push(<div className="table-wrap" key={i}><table><thead><tr>{rows[0].map((c,j)=><th key={j}>{inline(c.trim())}</th>)}</tr></thead><tbody>{rows.slice(2).map((r,j)=><tr key={j}>{r.map((c,k)=><td key={k}>{inline(c.trim())}</td>)}</tr>)}</tbody></table></div>);continue;}
  const heading=l.match(/^(#{1,6})\s+(.+)/);if(heading){out.push(heading[1].length<3?<h3 key={i}>{inline(heading[2])}</h3>:<h4 key={i}>{inline(heading[2])}</h4>);i++;continue;}
  if(/^[-*]\s/.test(l)||/^\d+\.\s/.test(l)){const ordered=/^\d/.test(l);const items=[];while(i<lines.length&&(ordered?/^\d+\.\s/:/^[-*]\s/).test(lines[i])){items.push(lines[i].replace(/^(?:[-*]|\d+\.)\s/,''));i++;}const children=items.map((x,j)=><li key={j}>{inline(x)}</li>);out.push(ordered?<ol key={i} start={Number(l.match(/^\d+/)?.[0]||1)}>{children}</ol>:<ul key={i}>{children}</ul>);continue;}
  if(l.startsWith('>')){const q=[];while(lines[i]?.startsWith('>')){q.push(lines[i].replace(/^>\s?/,''));i++;}out.push(<blockquote key={i}>{inline(q.join('\n'))}</blockquote>);continue;}
  if(l.startsWith('---')){out.push(<hr key={i}/>);i++;continue;}
  const para=[l];i++;while(i<lines.length&&lines[i].trim()&&!/^(#|>|\||[-*] |\d+\. |<)/.test(lines[i])){para.push(lines[i]);i++;}out.push(<p key={i}>{inline(para.join('\n'))}</p>);
 }
 return <div className="markdown">{out}</div>;
}
