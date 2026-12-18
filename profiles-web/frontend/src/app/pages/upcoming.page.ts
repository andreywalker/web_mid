import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { finalize } from 'rxjs';
import { PersonsService } from '../core/api/persons.service';
import { daysLabel } from '../core/dates';
import { Person } from '../core/models';
import { Avatar } from '../shared/avatar';

/** Birthdays in the next 30 days (the web version of the phone's reminders). */
@Component({
  selector: 'app-upcoming-page',
  imports: [DatePipe, RouterLink, MatChipsModule, MatIconModule, MatProgressBarModule, Avatar],
  template: `
    @if (loading()) { <mat-progress-bar mode="indeterminate" class="top-progress" /> }
    <section class="page narrow">
      <h1>Birthdays</h1>
      <p class="muted">Next 30 days</p>
      @if (error()) { <p class="error">{{ error() }}</p> }
      @if (!loading() && !error() && people().length === 0) {
        <div class="empty"><mat-icon>cake</mat-icon><p>No birthdays in the next 30 days</p></div>
      }
      <div class="list">
        @for (p of people(); track p.id) {
          <a class="person-row" [routerLink]="['/people', p.id]">
            <app-avatar [photo]="p.photo" [name]="p.first_name + ' ' + p.surname" />
            <div class="grow">
              <div class="title">{{ p.first_name }} {{ p.surname }}</div>
              <div class="muted small">{{ p.next_birthday | date: 'd MMMM' }} · turns {{ p.turns }}</div>
            </div>
            <mat-chip-set><mat-chip [highlighted]="p.days_until_birthday <= 7">{{ days(p.days_until_birthday) }}</mat-chip></mat-chip-set>
          </a>
        }
      </div>
    </section>
  `,
})
export class UpcomingPage {
  private persons = inject(PersonsService);
  people = signal<Person[]>([]);
  loading = signal(true);
  error = signal('');
  days = daysLabel;

  constructor() {
    this.persons.upcoming(30).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: (list) => this.people.set(list),
      error: (e: Error) => this.error.set(e.message),
    });
  }
}
