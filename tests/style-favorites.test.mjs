import test from 'node:test';
import assert from 'node:assert/strict';
import { SCOREBUG_STYLES, SUPPORTED_SCOREBUG_STYLES } from '../public/scorebug-styles.js';
import { SUPPORTED_LEAGUES } from '../public/sports.js';
import { normalizeFavoriteLeagueIds, normalizeFavoriteStyleIds, normalizePreferencePatch } from '../public/preferences-model.js';

test('favorite styles normalize known catalog IDs in saved order without changing the input',()=>{
  const input=Object.freeze(['f1-rounded-tower','nfl-blades','f1-rounded-tower','unknown','NFL-BLADES','nfl-blades ',null,{},42]);
  assert.deepEqual(normalizeFavoriteStyleIds(input),['nfl-blades']);
  for(const value of [undefined,null,{},'nfl-blades',42])assert.deepEqual(normalizeFavoriteStyleIds(value),[]);
  const all=SCOREBUG_STYLES.map(style=>style.id);
  assert.equal(all.length,84);
  assert.deepEqual(normalizeFavoriteStyleIds([...all,...all]),['nfl-blades']);
});

test('starring scorebug styles is an independent preference patch',()=>{
  assert.deepEqual(normalizePreferencePatch({favoriteStyleIds:['nfl-blades','unknown']}),{favoriteStyleIds:['nfl-blades']});
  assert.deepEqual(normalizePreferencePatch({favoriteStyleIds:[]}),{favoriteStyleIds:[]});
  assert.deepEqual(normalizePreferencePatch({leagueId:'nba',styleId:'nfl-cbs-eyebar',styleAuto:false,racingRows:22}),
    {leagueId:'nba',styleId:'nfl-blades',styleAuto:false,racingRows:22});
});

test('favorite leagues normalize supported league IDs, deduplicate, and preserve their order',()=>{
  assert.deepEqual(SUPPORTED_LEAGUES.map(league=>league.id),['nfl','nba','cfb']);
  assert.deepEqual(SUPPORTED_SCOREBUG_STYLES.map(style=>style.id),['nfl-blades']);
  const input=['nba','nfl','nba','unknown','NBA',null,{},42];
  assert.deepEqual(normalizeFavoriteLeagueIds(input),['nba','nfl']);
  assert.deepEqual(normalizeFavoriteLeagueIds(SUPPORTED_LEAGUES.map(league=>league.id)),['nfl','nba','cfb']);
  for(const value of [undefined,null,{},'nba',42])assert.deepEqual(normalizeFavoriteLeagueIds(value),[]);
  assert.deepEqual(normalizePreferencePatch({favoriteLeagueIds:['nhl','mlb','nhl','invalid']}),{favoriteLeagueIds:[]});
  assert.deepEqual(normalizePreferencePatch({darkMode:true}),{darkMode:true,appearanceMode:'dark'});
});
