export function Sprout({variant='hero'}:{variant?:'hero'|'rest'|'small'}){
 return <svg className={`sprout-art sprout-${variant}`} viewBox="0 0 360 285" fill="none" aria-hidden="true">
  <ellipse cx="180" cy="253" rx="109" ry="15" fill="#1F624A" opacity=".09"/>
  <path d="M73 182C48 158 55 108 81 83C119 43 215 33 267 76C318 118 310 196 269 222C211 257 113 230 73 182Z" fill="#D5E9BA"/>
  <path d="M118 151C84 143 77 163 91 179L128 198" stroke="#E6AA6C" strokeWidth="20" strokeLinecap="round"/>
  <path d="M235 149C261 133 279 151 266 170L243 199" stroke="#E6AA6C" strokeWidth="20" strokeLinecap="round"/>
  <path d="M123 107C123 76 147 56 181 56C221 56 242 85 241 117L238 194C236 220 216 232 182 232C148 232 125 219 125 194Z" fill="#F6C58A"/>
  <path d="M177 58C150 42 153 17 151 15C185 14 199 32 187 57" fill="#538B5C"/>
  <path d="M183 58C181 31 208 20 222 28C220 50 206 62 183 58Z" fill="#8BAA62"/>
  <ellipse cx="155" cy="123" rx="5.5" ry={variant==='rest'?2:8} fill="#283C33"/>
  <ellipse cx="210" cy="123" rx="5.5" ry={variant==='rest'?2:8} fill="#283C33"/>
  <ellipse cx="142" cy="139" rx="10" ry="6" fill="#EE9D81"/>
  <ellipse cx="224" cy="139" rx="10" ry="6" fill="#EE9D81"/>
  <path d="M174 140C179 148 187 148 193 140" stroke="#283C33" strokeWidth="3.5" strokeLinecap="round"/>
  <path d="M139 223L132 244C130 254 155 256 161 248L167 232M202 231L206 246C210 255 237 253 233 243L223 224" fill="#AF7153"/>
  <path d="M107 166C128 159 161 163 181 176C203 161 229 159 251 167L244 218C224 213 199 215 181 229C159 215 132 212 115 218Z" fill="#6A6F9F" stroke="#4D547E" strokeWidth="3" strokeLinejoin="round"/>
  <path d="M116 160C141 158 163 166 181 177C204 161 224 158 244 161L237 207C217 206 196 214 181 222C160 211 139 207 121 209Z" fill="#FFF9E9"/>
  <path d="M181 178V219M133 174L164 184M134 185L161 193M202 182L229 174M204 193L226 186" stroke="#D7D3BC" strokeWidth="3" strokeLinecap="round"/>
  <path d="M64 67L68 56L73 67L84 71L73 76L68 88L64 76L53 71Z" fill="#EDAB54"/>
  <path d="M288 186L291 178L295 186L303 190L295 193L291 201L288 193L280 190Z" fill="#B5B1D9"/>
  <g className="float-bubble"><path d="M254 47C254 29 267 23 286 24C311 24 321 35 316 54C312 66 297 70 282 66L265 76L267 61C259 57 254 53 254 47Z" fill="#FFFEF7"/><path d="M273 45L282 53L299 37" stroke="#5D896A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></g>
  {variant==='rest'&&<text x="65" y="132" fill="#7376A4" fontSize="30" fontWeight="800">z z</text>}
 </svg>
}
export function LogoMark(){return <svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="13" fill="#2D7356"/><path d="M11 11H22C29 11 31 15 31 20C31 25 27 28 22 28H17L11 33V11Z" fill="#F8ECCB"/><path d="M18 18V22M24 18V22" stroke="#2D7356" strokeWidth="2.5" strokeLinecap="round"/></svg>}
