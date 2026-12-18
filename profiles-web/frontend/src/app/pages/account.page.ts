import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { finalize } from 'rxjs';
import { AuthService } from '../core/api/auth.service';
import { Me } from '../core/models';
import { NotifyService } from '../core/notify.service';
import { Avatar } from '../shared/avatar';

/** The signed-in user: info, sync status, name, password, sign out. */
@Component({
  selector: 'app-account-page',
  imports: [DatePipe, ReactiveFormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule,
            MatInputModule, Avatar],
  template: `
    <section class="page narrow stack">
      <h1>Account</h1>
      @if (auth.user(); as u) {
        <mat-card appearance="outlined">
          <mat-card-content class="profile-head">
            <app-avatar [name]="u.display_name" [size]="72" />
            <div>
              <h2>{{ u.display_name }}</h2>
              <p class="muted">{{ u.email }}</p>
              @if (me(); as m) {
                <p class="muted small">
                  <mat-icon inline>sync</mat-icon>
                  Last change: {{ m.backup.updated_at ? (m.backup.updated_at | date: 'd MMM y, HH:mm') : 'none' }}
                  · revision {{ m.backup.revision }}
                </p>
              }
            </div>
          </mat-card-content>
          <mat-card-actions>
            <button mat-stroked-button (click)="logout()"><mat-icon>logout</mat-icon>Sign out</button>
          </mat-card-actions>
        </mat-card>
      }

      <mat-card appearance="outlined">
        <mat-card-header><mat-card-title>Name</mat-card-title></mat-card-header>
        <mat-card-content>
          <form [formGroup]="nameForm" (ngSubmit)="saveName()" class="inline-form">
            <mat-form-field class="grow">
              <mat-label>Display name</mat-label>
              <input matInput formControlName="display_name" maxlength="100" />
              @if (nameForm.invalid) { <mat-error>Required</mat-error> }
            </mat-form-field>
            <button mat-flat-button type="submit" [disabled]="busy() || nameForm.invalid || nameForm.pristine">Save</button>
          </form>
        </mat-card-content>
      </mat-card>

      <mat-card appearance="outlined">
        <mat-card-header><mat-card-title>Password</mat-card-title></mat-card-header>
        <mat-card-content>
          <form [formGroup]="passForm" (ngSubmit)="savePassword()" class="stack">
            <mat-form-field>
              <mat-label>Current password</mat-label>
              <input matInput type="password" formControlName="old_password" autocomplete="current-password" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>New password</mat-label>
              <input matInput type="password" formControlName="new_password" autocomplete="new-password" />
              <mat-hint>At least 8 characters. Other devices will be signed out.</mat-hint>
              @if (passForm.controls.new_password.invalid) { <mat-error>At least 8 characters</mat-error> }
            </mat-form-field>
            <mat-form-field>
              <mat-label>Repeat new password</mat-label>
              <input matInput type="password" formControlName="confirm" autocomplete="new-password" />
            </mat-form-field>
            <div><button mat-flat-button type="submit" [disabled]="busy()">Change password</button></div>
          </form>
        </mat-card-content>
      </mat-card>
    </section>
  `,
})
export class AccountPage {
  auth = inject(AuthService);
  private router = inject(Router);
  private notify = inject(NotifyService);
  private fb = inject(NonNullableFormBuilder);

  me = signal<Me | null>(null);
  busy = signal(false);
  nameForm = this.fb.group({ display_name: [this.auth.user()?.display_name ?? '', Validators.required] });
  passForm = this.fb.group({
    old_password: ['', Validators.required],
    new_password: ['', [Validators.required, Validators.minLength(8)]],
    confirm: ['', Validators.required],
  });

  constructor() {
    this.auth.me().subscribe({ next: (m) => this.me.set(m), error: (e: Error) => this.notify.error(e.message) });
  }

  saveName(): void {
    this.busy.set(true);
    this.auth.updateName(this.nameForm.getRawValue().display_name.trim())
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.nameForm.markAsPristine();
          this.notify.ok('Name saved');
        },
        error: (e: Error) => this.notify.error(e.message),
      });
  }

  savePassword(): void {
    if (this.passForm.invalid) {
      this.passForm.markAllAsTouched();
      return;
    }
    const { old_password, new_password, confirm } = this.passForm.getRawValue();
    if (new_password !== confirm) {
      this.notify.error('Passwords do not match');
      return;
    }
    this.busy.set(true);
    this.auth.changePassword(old_password, new_password)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.passForm.reset();
          this.notify.ok('Password changed');
        },
        error: (e: Error) => this.notify.error(e.message),
      });
  }

  logout(): void {
    this.auth.logout().subscribe(() => {
      this.notify.ok('Signed out');
      this.router.navigateByUrl('/');
    });
  }
}
