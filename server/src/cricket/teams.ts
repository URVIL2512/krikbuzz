import type { TeamCode, TeamInfo } from '../../../shared/types.js';

export interface Team extends TeamInfo {
  players: string[];
  bowlers: number[];
  keeper: number;
}

export const TEAMS: Record<TeamCode, Team> = {
  IND: {
    code: 'IND',
    name: 'India',
    players: [
      'Arjun Kumar',
      'Rohan Mehta',
      'Vikram Nair',
      'Kabir Malhotra',
      'Dev Rathore',
      'Ishaan Kulkarni',
      'Aarav Solanki',
      'Nikhil Bhosale',
      'Tejas Chauhan',
      'Farhan Qureshi',
      'Yash Thakkar',
    ],
    bowlers: [4, 6, 7, 8, 9, 10],
    keeper: 5,
  },
  AUS: {
    code: 'AUS',
    name: 'Australia',
    players: [
      'Liam Carter',
      'Noah Bennett',
      'Jack Sullivan',
      'Ethan Marlowe',
      'Mason Fletcher',
      'Cooper Hayes',
      'Riley Donovan',
      'Blake Harrington',
      'Hudson Pryce',
      'Angus Whitlock',
      'Zane Mercer',
    ],
    bowlers: [4, 6, 7, 8, 9, 10],
    keeper: 5,
  },
};

export function otherTeam(code: TeamCode): TeamCode {
  return code === 'IND' ? 'AUS' : 'IND';
}

export function playerName(team: TeamCode, playerIndex: number): string {
  return TEAMS[team].players[playerIndex];
}

export function teamInfo(code: TeamCode): TeamInfo {
  return { code, name: TEAMS[code].name };
}
