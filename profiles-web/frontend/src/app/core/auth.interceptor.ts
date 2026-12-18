import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './api/auth.service';

/** Readable message from an API error ({"error": "..."}). */
export function errorMessage(err: HttpErrorResponse): string {
  if (err.status === 0) return 'Server is unreachable';
  const message = err.error?.error;
  return typeof message === 'string' ? message : `Request failed (${err.status})`;
}

/** Adds the token to every API request; on 401 ends the session and opens Sign in. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.getToken();
  const request = token && req.url.startsWith('/api/')
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(request).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && token) {
        const wasLoggedIn = auth.isLoggedIn();
        auth.clear();
        if (wasLoggedIn) router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
      }
      return throwError(() => new Error(errorMessage(err)));
    }),
  );
};
