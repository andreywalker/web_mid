import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, firstValueFrom, map, of, tap } from 'rxjs';
import { AuthResponse, Me, User } from '../models';

const TOKEN_KEY = 'profiles.token';

/** Session: the token (localStorage) and the signed-in user (a signal). */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);

  readonly user = signal<User | null>(null);
  readonly isLoggedIn = computed(() => this.user() !== null);

  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  /** At startup: a saved token is checked with the server. */
  init(): Promise<void> {
    if (!this.getToken()) return Promise.resolve();
    return firstValueFrom(this.me())
      .then((me) => this.user.set(me.user))
      .catch(() => this.clear());
  }

  me(): Observable<Me> {
    return this.http.get<Me>('/api/auth/me');
  }

  login(email: string, password: string): Observable<User> {
    return this.http.post<AuthResponse>('/api/auth/login', { email, password }).pipe(map((r) => this.save(r)));
  }

  register(display_name: string, email: string, password: string): Observable<User> {
    return this.http
      .post<AuthResponse>('/api/auth/register', { display_name, email, password })
      .pipe(map((r) => this.save(r)));
  }

  /** Ends the session on the server, then forgets it here (even if the server is unreachable). */
  logout(): Observable<unknown> {
    return this.http.post('/api/auth/logout', {}).pipe(
      catchError(() => of(null)),
      finalize(() => this.clear()),
    );
  }

  updateName(display_name: string): Observable<User> {
    return this.http.patch<{ user: User }>('/api/auth/me', { display_name }).pipe(
      map((r) => r.user),
      tap((u) => this.user.set(u)),
    );
  }

  changePassword(old_password: string, new_password: string): Observable<unknown> {
    return this.http.post('/api/auth/change-password', { old_password, new_password });
  }

  clear(): void {
    localStorage.removeItem(TOKEN_KEY);
    this.user.set(null);
  }

  private save(res: AuthResponse): User {
    localStorage.setItem(TOKEN_KEY, res.token);
    this.user.set(res.user);
    return res.user;
  }
}
