import type { ReservationPlatform } from '@/types/reservation';
import type { ReservationAdapter } from '../types';
import { catchtableAdapter } from './catchtable';
import { naverAdapter } from './naver';

const adapters: ReservationAdapter[] = [catchtableAdapter, naverAdapter];

export function getAdapter(url: string): ReservationAdapter | null {
  return adapters.find((a) => a.canHandle(url)) ?? null;
}

export function detectPlatform(url: string): ReservationPlatform {
  const adapter = getAdapter(url);
  return adapter ? adapter.name : 'unsupported';
}
