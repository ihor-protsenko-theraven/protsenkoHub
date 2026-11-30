import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.ready()) {
    return auth.user() ? true : router.createUrlTree(['/login']);
  }
  return auth.restoreForNavigation().pipe(
    map(() => true),
    catchError(() => of(auth.startupFailed() ? false : router.createUrlTree(['/login']))),
  );
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const app = router.createUrlTree(['/app/home']);
  if (auth.ready()) {
    return auth.user() ? app : true;
  }
  return auth.restoreForNavigation().pipe(
    map(() => app),
    catchError(() => of(!auth.startupFailed())),
  );
};
