import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';

/** Guest home page. */
@Component({
  selector: 'app-welcome-page',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule],
  template: `
    <section class="page hero">
      <img class="hero-logo" src="logo.svg" alt="" width="96" height="96" />
      <h1>Profiles <span class="muted">· Досье</span></h1>
      <p class="lead">Birthdays, wishlists and details about the people you know. In one place.</p>
      <div class="actions">
        <a mat-flat-button routerLink="/register">Create account</a>
        <a mat-stroked-button routerLink="/login">Sign in</a>
      </div>
    </section>

    <section class="page card-grid">
      @for (f of features; track f.title) {
        <mat-card appearance="outlined">
          <mat-card-content>
            <mat-icon class="feature-icon">{{ f.icon }}</mat-icon>
            <h3>{{ f.title }}</h3>
            <p class="muted">{{ f.text }}</p>
          </mat-card-content>
        </mat-card>
      }
    </section>
  `,
})
export class WelcomePage {
  features = [
    { icon: 'badge', title: 'Profiles', text: 'Photo, birthday, contacts and how you met.' },
    { icon: 'folder_shared', title: 'Groups', text: 'Family, friends, work. Your own groups.' },
    { icon: 'tune', title: 'Custom fields', text: 'Favorite color, wishlist, facts or anything else.' },
    { icon: 'cake', title: 'Birthdays', text: 'Upcoming birthdays for the next 30 days.' },
    { icon: 'sync', title: 'Phone sync', text: 'The same account and data as the Android app.' },
    { icon: 'share', title: 'Shared cards', text: 'Send a wishlist link. No account needed to view it.' },
  ];
}
