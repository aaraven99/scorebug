import { ENABLED_SCOREBUG_STYLE_IDS } from './release-capabilities.js';

/** User-supplied Scorebug Reference Atlas (2026), pages 3–38.
 * Independent responsive interpretations, not broadcaster assets.
 * A style changes presentation; the sport always owns its rules and data. */
export const DEFAULT_STYLE = 'nfl-blades';
const entries = [
[1,'nfl-foxbox','NFL-Corner Classic','football','FOX','1994–1995',3,'corner','classic'],
[2,'nfl-fox-overhead-metal','Overhead Metal (Silver)','football','FOX','2006–2009',3,'banner','silver'],
[3,'nfl-fox-team-box','Team Box','football','FOX','2010–2011',3,'pods','team-box'],
[4,'nfl-fox-horizontal-box','Horizontal Team Box','football','FOX','2012–2013',4,'corner','metal'],
[5,'nfl-fox-compact-box','Compact Team Box ’14','football','FOX','2014–2015',4,'columns','compact'],
[6,'nfl-fox-lower-third','Lower Third','football','FOX','2017–2019',4,'banner','fox-flat'],
[7,'nfl-blades','Blades','football','FOX','2020–2022',5,'blades','original'],
[8,'nfl-fox-visor','Visor','football','FOX','2023–2024',5,'pods','visor'],
[9,'nfl-fox-minimalist','Minimalist (Lettermarks)','football','FOX','2025',5,'minimal','names'],
[10,'nfl-fox-minimalist-logos','Minimalist (Logos)','football','FOX','2025',6,'minimal','logos'],
[11,'nfl-cbs-overhead-box','Overhead Box','football','CBS','2009–2012',6,'banner','blue-metal'],
[12,'nfl-cbs-overhead-metal','Overhead Metal (Purple)','football','CBS','2013–2016',6,'banner','purple-metal'],
[13,'nfl-cbs-team-lower-third','Team Lower Third','football','CBS','2016–2021',7,'banner','cbs-flat'],
[14,'nfl-cbs-deconstructed','Deconstructed Lower Third','football','CBS','2021–2024',7,'banner','deconstructed'],
[15,'nfl-cbs-cg-lower-third','CG Deconstructed Lower Third','football','CBS','2024–2025',7,'banner','cbs-bevel'],
[16,'nfl-cbs-eyebar','Deconstructed Pod','football','CBS','2025',8,'pods','eyebar'],
[17,'nfl-nbc-metallic','Wide Metallic Banner','football','NBC','2015–2018',8,'banner','light-metal'],
[18,'nfl-nbc-bladed','Bladed Metallic Banner','football','NBC','2018–2022',8,'banner','bladed-metal'],
[19,'nfl-nbc-pods','Pods','football','NBC','2022–2026',9,'pods','circle'],
[20,'nfl-nbc-rounded-pods','Rounded Triangle Pods','football','NBC','2026',9,'pods','triangle'],
[21,'nfl-mnf-arrow','NFL-Arrow Bar','football','ESPN','2018',9,'banner','arrow'],
[22,'nfl-mnf-venom','NFL-Green Accent Bar','football','ESPN','2019',10,'banner','venom'],
[23,'nfl-mnf-neon','NFL-Neon Bar','football','ESPN / ABC','2023–2025',10,'banner','neon'],
[24,'nfl-mnf-compact','NFL-Compact Pill','football','ESPN / ABC','2026',10,'pods','compact-pill'],
[25,'nfl-tnf-shield','NFL-Shield Panels','football','Prime Video','2022',11,'pods','shield'],
[26,'nfl-network-exclusive','NFL-Channel Strip','football','NFL Network','2022–2025',11,'banner','network'],
[27,'nfl-netflix-christmas','NFL-Curved Holiday Bar','football','Netflix','2024',11,'pods','curved'],
[28,'nfl-netflix-gridiron','NFL-Gridiron Panels','football','Netflix','2026',12,'pods','gridiron'],
[29,'nfl-youtube-modular','NFL-White Modular','football','YouTube','2025',12,'pods','white'],
[30,'cfb-school-spirit','School Spirit','football','FOX / FS1','2023',13,'pods','school'],
[31,'cfb-nbc-center','CFB-Centered Bar','football','NBC','2023',13,'pods','college'],
[32,'cfb-sec-large-number','CFB-Large Numbers','football','ABC / ESPN','2024',13,'pods','large'],
[33,'cfb-playoff-silver','CFB-Playoff Silver','football','ESPN / TNT','2024',14,'banner','playoff'],
[34,'cfb-espn-2025','CFB-Dark Pods','football','ESPN','2025',14,'pods','college-dark'],
[35,'nba-bally-banner','NBA-Full-Width Ticker','basketball','Bally Sports','2022–2023',15,'banner','ticker'],
[36,'nba-espn-two-tier','NBA-Two-Tier Bar','basketball','ESPN / ABC','2022–2023',15,'banner','two-tier'],
[37,'nba-tnt-simple-box','Simple Box (Basketball)','basketball','TNT','2022–2023',16,'corner','tnt'],
[38,'nba-nbc-pods','NBA Pods','basketball','NBC / Peacock','2025',16,'pods','nba-pods'],
[39,'nba-chsn-stack','NBA-Vertical Stack','basketball','Chicago Sports Network','2024',17,'columns','chsn'],
[40,'nba-prime-panels','NBA-Logo Panels','basketball','Prime Video','2025–2026',17,'pods','nba-prime'],
[41,'cbb-tournament','Tournament Lower Third','basketball','CBS / Turner','2021',18,'banner','tournament'],
[42,'cbb-espn-center','CBB-Central Clock','basketball','ESPN','2026',18,'pods','cbb-center'],
[43,'cbb-fox-large-logo','CBB-Large Logos','basketball','FOX / FS1 / BTN','2021',18,'banner','large-logo'],
[44,'mlb-fox-logo-pod','MLB-Logo Pods','baseball','FOX','2026',19,'diamond','logo-pod'],
[45,'mlb-fox-diamond','MLB-Diamond Box','baseball','FOX','2021',19,'diamond','diamond-box'],
[46,'mlb-espn-slim','MLB-Slim Strip','baseball','ESPN','2026',20,'banner','baseball-slim'],
[47,'mlb-tnt-stack','MLB-Stacked Box','baseball','TNT Sports / TBS','2026',20,'corner','baseball'],
[48,'mlb-apple-compact','MLB-Compact Diamond','baseball','Apple TV','2026',21,'diamond','apple'],
[49,'mlb-nbc-horizontal','MLB-Horizontal Bar','baseball','NBC','2026',21,'banner','baseball'],
[50,'nhl-nbc-diamond-lights','Diamond Lights','hockey','NBC','2021',22,'corner','hockey-diamond'],
[51,'nhl-espn-corner','NHL-Corner Box','hockey','ESPN','2021',22,'corner','hockey'],
[52,'nhl-tnt-simple-box','Simple Box (Hockey)','hockey','TNT','2021–2023',23,'corner','hockey-tnt'],
[53,'nhl-sportsnet-bar','NHL-Color Bar','hockey','Sportsnet','2021',23,'banner','sportsnet'],
[54,'soccer-field-of-play','Soccer-Field of Play','soccer','Premier League','2016',24,'pods','pl-white'],
[55,'soccer-premier-league','Soccer-Purple Panels','soccer','Premier League','2023–2024',24,'pods','pl-purple'],
[56,'soccer-world-cup-flags','Soccer-Flag Panels','soccer','FOX / FS1','2022',24,'banner','world-cup'],
[57,'soccer-mls-white','Soccer-White Strip','soccer','Apple TV / MLS','2023',25,'banner','mls'],
[58,'soccer-champions-league','Soccer-Blue Bar','soccer','CBS / UEFA','2026',25,'banner','ucl'],
[59,'soccer-laliga-stack','Soccer-Vertical Stack','soccer','LaLiga','2026',25,'corner','laliga'],
[60,'f1-classic-yellow','F1-Classic Yellow','racing','Formula 1','1994–2003',26,'timing','classic'],
[61,'f1-white-red','F1-White and Red','racing','Formula 1','2004–2009',26,'timing','white-red'],
[62,'f1-slanted-strips','F1-Slanted Strips','racing','Formula 1','2010–2014',27,'timing','slanted'],
[63,'f1-slim-tower','F1-Slim Tower','racing','Formula 1','2015–2017',27,'timing','slim'],
[64,'f1-driver-panels','F1-Driver Panels','racing','Formula 1','2018',28,'timing','panels'],
[65,'f1-rounded-tower','F1-Rounded Tower','racing','Formula 1','2022',28,'timing','rounded'],
[66,'f1-2026-tower','F1-Outlined Tower','racing','Formula 1','2026',29,'timing','modern'],
// Reference 67 is F1 TV Multiview, a viewing interface rather than a scorebug.
[68,'indycar-full-name','IndyCar-Full Name Tower','racing','NBC','2022',30,'timing','full-name'],
[69,'nascar-stage-lap','NASCAR-Stage and Lap','racing','FOX / FS1','2022',30,'timing','stage'],
[70,'tennis-wimbledon-green','Tennis-Court Green','tennis','Wimbledon','2025',31,'sets','green'],
[71,'tennis-wimbledon-purple','Tennis-Violet Sets','tennis','ESPN','2025',31,'sets','purple'],
[72,'tennis-australian-open','Tennis-Cyan Sets','tennis','Australian Open','2024',32,'sets','cyan'],
[73,'tennis-us-open','Tennis-Yellow Sets','tennis','US Open','2022',32,'sets','yellow'],
[74,'cricket-sky-blue','Cricket-Sky Blue','cricket','Sky Sports / Fox Cricket','2026 example',33,'cricket','blue'],
[75,'cricket-seven-center','Cricket-Centered Innings','cricket','Seven','2026 example',33,'cricket','yellow'],
[76,'cricket-west-indies','Cricket-Maroon Innings','cricket','Cricket West Indies','2026 example',34,'cricket','maroon'],
[77,'cricket-fox-purple','Cricket-Purple Innings','cricket','Fox Cricket','2023–2024',34,'cricket','purple'],
[78,'rugby-super-rugby','Rugby-Color Pods','rugby','Super Rugby Pacific','2026 example',35,'pods','rugby'],
[79,'rugby-nrl-tackle','Rugby-Tackle Strip','rugby','Fox League','2025',35,'banner','tackle'],
[80,'rugby-friday-night','Rugby-Night Match Bar','rugby','Nine','2025',36,'banner','footy'],
[81,'golf-pga-mini','Golf-Mini Leaderboard','golf','CBS / PGA Tour','2021',37,'timing','golf-mini'],
[82,'golf-liv-pylon','Golf-Position Tower','golf','LIV Golf','2023',37,'timing','golf-pylon'],
[83,'volleyball-vnl','Volleyball-Sets and Points','volleyball','VNL / ESPN','2023',38,'pods','vnl'],
[84,'volleyball-btn','Volleyball-Two-Tone Pods','volleyball','Big Ten Network','2024',38,'pods','volleyball'],
];
const descriptions={blades:'Slanted team panels with a centered game clock beneath.',corner:'Stacked team rows with a separate clock and situation panel.',banner:'A slim broadcast strip with distinct team, score and game-information cells.',columns:'Compact team columns with a shared game-information panel.',pods:'Team pods surrounding the center game information.',minimal:'Open score and logo treatment around a compact clock.',diamond:'A baseball panel with the reported bases, count and inning.',timing:'A classification tower with positions and reported timing.',sets:'Player rows with individual set scores and current points when reported.',cricket:'An innings score with batting and bowling information when reported.'};
const atlasStyles=entries.map(([referenceNumber,id,name,sport,network,era,referencePage,family,variant])=>Object.freeze({id,name,label:name,sport,network,era,referenceNumber,referencePage,family,variant,description:descriptions[family]}));
const originalStyles=[Object.freeze({id:'f1-pitwall',name:'Pitwall',label:'Pitwall',sport:'racing',network:'Scorebug Original',era:'2026',referenceNumber:null,referencePage:null,family:'timing',variant:'pitwall',description:'A detailed timing tower for reported Formula 1 race data.'})];
export const SCOREBUG_STYLES=Object.freeze([...atlasStyles,...originalStyles]);
export const SUPPORTED_SCOREBUG_STYLES=Object.freeze(SCOREBUG_STYLES.filter(style=>ENABLED_SCOREBUG_STYLE_IDS.includes(style.id)));
const byId=new Map(SCOREBUG_STYLES.map(style=>[style.id,style]));
export function getScorebugStyle(id){return byId.get(id)||byId.get(DEFAULT_STYLE);}
export function isScorebugStyle(id){return byId.has(id);}
export function stylesForSport(sport){return SCOREBUG_STYLES.filter(style=>style.sport===sport);}
export function defaultStyleForSport(){return DEFAULT_STYLE;}
export function styleDescription(styleId,game){const style=getScorebugStyle(styleId),sport=game?.sport||'football';return `Inspired by a broadcast layout from ${style.era.replace(/ example$/, '')}. ${style.description}${style.sport!==sport?' Adapted to the selected sport; its own scores and statistics are retained.':''}`;}
