import { scorebugDimensions } from './scorebug-layout.js';
import { getLeague } from './sports.js';
import { MAX_MULTIVIEW_GAMES } from './release-capabilities.js';

/** Side-snapped and vertical widgets keep multiple games in two columns. */
export function effectiveFloatingLayout(preferences = {}) {
  if (preferences.orientation === 'vertical' || ['middle-left', 'middle-right'].includes(preferences.anchor)) return 'side-by-side';
  return preferences.floatingLayout === 'stacked' ? 'stacked' : 'side-by-side';
}

/** Browser content size, including the hover toolbar and a possible feed badge. */
export function widgetPopupSize(preferences = {}) {
  const { orientation = 'horizontal', scale = 1 } = preferences;
  const side = orientation === 'vertical';
  const factor = Number.isFinite(scale) ? Math.max(.65, Math.min(1.8, scale)) : 1;
  const league = getLeague(preferences.leagueId || 'nfl');
  const dimensions = scorebugDimensions({ leagueId: league?.id, sport: league?.sport, kind: league?.kind }, preferences);
  const count=Array.isArray(preferences.floatingGames)?Math.min(MAX_MULTIVIEW_GAMES,preferences.floatingGames.length):0;
  if(count>1){
    const layout=effectiveFloatingLayout(preferences),columns=side?2:layout==='stacked'?1:2,rows=Math.ceil(count/columns),gap=8;
    const cardDimensions=scorebugDimensions({ leagueId: league?.id, sport: league?.sport, kind: league?.kind },{...preferences,orientation:side?'vertical':'horizontal'});
    const width=Math.round((side?328:layout==='stacked'?520:720)*factor+(side?16:0));
    const cardWidth=(width-16-gap*(columns-1))/columns;
    const ratio=(cardDimensions.height+cardDimensions.statusHeight)/cardDimensions.width;
    const artworkHeight=cardWidth*ratio*rows+(rows-1)*4;
    return {width,height:Math.ceil(artworkHeight)+(side?64:39)};
  }
  const width = Math.round((side ? 160 : 520) * factor);
  const artworkHeight = (width - 16) * (dimensions.height + dimensions.statusHeight) / dimensions.width;
  return { width, height: Math.ceil(artworkHeight) + (side ? 64 : 39) };
}
