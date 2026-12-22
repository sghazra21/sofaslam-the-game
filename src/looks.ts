import type { Look } from './render/character.ts';

export const LOOKS: (Look & { name: string })[] = [
  { name: 'Milo', body: 'male', shirt: 0x2f7de1, trim: 0xffffff, skin: 0xf2c199, hair: 0x5a3420 },
  { name: 'Zoe', body: 'female', shirt: 0xff5d5d, trim: 0xffffff, skin: 0xf6cfae, hair: 0xd9853b },
  { name: 'Ravi', body: 'male', shirt: 0xffb02e, trim: 0x17244d, skin: 0xb97a4e, hair: 0x1d1a22 },
  { name: 'Amara', body: 'female', shirt: 0x8b5cf6, trim: 0xffd84a, skin: 0x7c4a30, hair: 0x231a1e },
  { name: 'Kenji', body: 'male', shirt: 0x2fae66, trim: 0xffffff, skin: 0xf0c9a0, hair: 0x20232e },
  { name: 'Lena', body: 'female', shirt: 0x18a7b5, trim: 0xffffff, skin: 0xe0a57c, hair: 0x4a2a1c },
];
