import { HttpClient, HttpContext } from '@angular/common/http';
import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { API_BASE_URL } from '../configs/api.config';
import { SERVER_WAKE } from '../configs/server-wake.config';
import { SILENT_API_ERROR } from '../toast/api-error.interceptor';

let lastPingAt = 0;

/**
 * Будить сервер (Render засинає після 15 хв простою) у момент переходу на екран,
 * ще до завантаження його коду. Навігацію не затримує: пінг іде паралельно.
 */
export const serverWakeGuard: CanActivateFn = () => {
  const now = Date.now();
  if (now - lastPingAt >= SERVER_WAKE.minIntervalMs) {
    lastPingAt = now;
    inject(HttpClient)
      .get(`${API_BASE_URL}${SERVER_WAKE.path}`, {
        context: new HttpContext().set(SILENT_API_ERROR, true),
      })
      .subscribe({ error: () => { lastPingAt = 0; } });
  }
  return true;
};
