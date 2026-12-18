import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { finalize } from 'rxjs';
import { AuthService } from '../core/api/auth.service';
import { NotifyService } from '../core/notify.service';

@Component({
  selector: 'app-register-page',
  imports: [ReactiveFormsModule, RouterLink, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule,
            MatProgressBarModule],
  template: `
    <mat-card class="auth-card" appearance="outlined">
      @if (loading()) { <mat-progress-bar mode="indeterminate" /> }
      <mat-card-header><mat-card-title>Create account</mat-card-title></mat-card-header>
      <mat-card-content>
        <form [formGroup]="form" (ngSubmit)="submit()" class="stack">
          @if (error()) { <p class="error">{{ error() }}</p> }
          <mat-form-field>
            <mat-label>Name</mat-label>
            <input matInput formControlName="display_name" autocomplete="name" maxlength="100" />
            @if (form.controls.display_name.invalid) { <mat-error>Required</mat-error> }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Email</mat-label>
            <input matInput type="email" formControlName="email" autocomplete="email" />
            @if (form.controls.email.invalid) { <mat-error>Enter a valid email</mat-error> }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Password</mat-label>
            <input matInput type="password" formControlName="password" autocomplete="new-password" />
            <mat-hint>At least 8 characters</mat-hint>
            @if (form.controls.password.invalid) { <mat-error>At least 8 characters</mat-error> }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Repeat password</mat-label>
            <input matInput type="password" formControlName="confirm" autocomplete="new-password" />
          </mat-form-field>
          <button mat-flat-button type="submit" [disabled]="loading()">Create account</button>
          <p class="muted center">Have an account? <a routerLink="/login">Sign in</a></p>
        </form>
      </mat-card-content>
    </mat-card>
  `,
})
export class RegisterPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  private notify = inject(NotifyService);

  form = inject(NonNullableFormBuilder).group({
    display_name: ['', [Validators.required, Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    confirm: ['', Validators.required],
  });
  loading = signal(false);
  error = signal('');

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { display_name, email, password, confirm } = this.form.getRawValue();
    if (password !== confirm) {
      this.error.set('Passwords do not match');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.auth.register(display_name.trim(), email, password).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => {
        this.notify.ok('Account created');
        this.router.navigateByUrl('/people');
      },
      error: (e: Error) => this.error.set(e.message),
    });
  }
}
