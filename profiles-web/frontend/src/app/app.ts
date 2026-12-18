import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { debounceTime, filter, map } from 'rxjs';
import { AuthService } from './core/api/auth.service';
import { NotifyService } from './core/notify.service';
import { ThemeService } from './core/theme.service';

/** App shell: top bar (navigation, people search, settings, account) + the current page. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ReactiveFormsModule, MatToolbarModule, MatButtonModule,
            MatIconModule, MatMenuModule, MatTooltipModule],
  template: `
    <mat-toolbar class="topbar">
      <a class="brand" [routerLink]="auth.isLoggedIn() ? '/people' : '/'">
        <img src="logo.svg" alt="" width="32" height="32" /><span>Profiles</span>
      </a>

      @if (auth.user(); as user) {
        <nav class="nav">
          @for (link of links; track link.path) {
            <a mat-button [routerLink]="link.path" routerLinkActive="active" [matTooltip]="link.label">
              <mat-icon>{{ link.icon }}</mat-icon><span class="nav-label">{{ link.label }}</span>
            </a>
          }
        </nav>
        <span class="mobile-spacer"></span>

        <label class="top-search">
          <mat-icon>search</mat-icon>
          <input [formControl]="search" placeholder="Search people" aria-label="Search people" />
          @if (search.value) {
            <button mat-icon-button (click)="search.setValue('')" aria-label="Clear"><mat-icon>close</mat-icon></button>
          }
        </label>

        <button mat-icon-button (click)="theme.toggle()" matTooltip="Light / dark"><mat-icon>contrast</mat-icon></button>
        <a mat-icon-button routerLink="/settings" routerLinkActive="active" matTooltip="Settings"><mat-icon>settings</mat-icon></a>
        <button mat-icon-button [matMenuTriggerFor]="menu" [matTooltip]="user.display_name">
          <mat-icon>account_circle</mat-icon>
        </button>
        <mat-menu #menu="matMenu">
          <div class="menu-user">{{ user.display_name }}<br /><span class="muted small">{{ user.email }}</span></div>
          <a mat-menu-item routerLink="/account"><mat-icon>manage_accounts</mat-icon>Account</a>
          <button mat-menu-item (click)="logout()"><mat-icon>logout</mat-icon>Sign out</button>
        </mat-menu>
      } @else {
        <span class="spacer"></span>
        <button mat-icon-button (click)="theme.toggle()" matTooltip="Light / dark"><mat-icon>contrast</mat-icon></button>
        <a mat-button routerLink="/login">Sign in</a>
        <a mat-flat-button routerLink="/register">Sign up</a>
      }
    </mat-toolbar>

    <main><router-outlet /></main>
  `,
})
export class App {
  auth = inject(AuthService);
  theme = inject(ThemeService);
  private router = inject(Router);
  private notify = inject(NotifyService);

  links = [
    { path: '/people', label: 'People', icon: 'group' },
    { path: '/upcoming', label: 'Birthdays', icon: 'cake' },
    { path: '/history', label: 'History', icon: 'history' },
  ];

  /** The search box drives /people?q=... ; it also shows the q of the current URL (after a reload). */
  search = new FormControl('', { nonNullable: true });

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed(destroyRef))
      .subscribe(() => {
        const q = this.onPeople() ? (this.router.parseUrl(this.router.url).queryParams['q'] ?? '') : '';
        if (q !== this.search.value) this.search.setValue(q, { emitEvent: false });
      });

    this.search.valueChanges
      .pipe(debounceTime(350), map((v) => v.trim()), takeUntilDestroyed(destroyRef))
      .subscribe((q) => {
        if (this.onPeople()) {
          if (q === (this.router.parseUrl(this.router.url).queryParams['q'] ?? '')) return;
          this.router.navigate(['/people'], { queryParams: { q: q || null, page: null }, queryParamsHandling: 'merge' });
        } else if (q) {
          this.router.navigate(['/people'], { queryParams: { q } });
        }
      });
  }

  private onPeople(): boolean {
    return this.router.url === '/people' || this.router.url.startsWith('/people?');
  }

  logout(): void {
    this.auth.logout().subscribe(() => {
      this.notify.ok('Signed out');
      this.router.navigateByUrl('/');
    });
  }
}
