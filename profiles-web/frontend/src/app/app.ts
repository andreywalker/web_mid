import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AuthService } from './core/api/auth.service';
import { NotifyService } from './core/notify.service';
import { ThemeService } from './core/theme.service';

/** App shell: top bar + the current page. Guests and users see different menus. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatToolbarModule, MatButtonModule, MatIconModule,
            MatMenuModule, MatTooltipModule],
  template: `
    <mat-toolbar class="topbar">
      <a class="brand" [routerLink]="auth.isLoggedIn() ? '/people' : '/'">
        <mat-icon>contacts</mat-icon><span>Profiles</span>
      </a>

      @if (auth.user(); as user) {
        <nav class="nav">
          @for (link of links; track link.path) {
            <a mat-button [routerLink]="link.path" routerLinkActive="active" [matTooltip]="link.label">
              <mat-icon>{{ link.icon }}</mat-icon><span class="nav-label">{{ link.label }}</span>
            </a>
          }
        </nav>
        <span class="spacer"></span>
        <button mat-icon-button (click)="theme.toggle()" matTooltip="Light / dark">
          <mat-icon>contrast</mat-icon>
        </button>
        <button mat-button [matMenuTriggerFor]="menu">
          <mat-icon>account_circle</mat-icon><span class="nav-label">{{ user.display_name }}</span>
        </button>
        <mat-menu #menu="matMenu">
          <a mat-menu-item routerLink="/account"><mat-icon>manage_accounts</mat-icon>Account</a>
          <button mat-menu-item (click)="logout()"><mat-icon>logout</mat-icon>Sign out</button>
        </mat-menu>
      } @else {
        <span class="spacer"></span>
        <button mat-icon-button (click)="theme.toggle()" matTooltip="Light / dark">
          <mat-icon>contrast</mat-icon>
        </button>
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
    { path: '/settings', label: 'Settings', icon: 'settings' },
  ];

  logout(): void {
    this.auth.logout().subscribe(() => {
      this.notify.ok('Signed out');
      this.router.navigateByUrl('/');
    });
  }
}
