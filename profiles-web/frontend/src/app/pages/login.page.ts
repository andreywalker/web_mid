import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { finalize } from 'rxjs';
import { AuthService } from '../core/api/auth.service';
import { NotifyService } from '../core/notify.service';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, RouterLink, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule,
            MatProgressBarModule],
  template: `
    <mat-card class="auth-card" appearance="outlined">
      @if (loading()) { <mat-progress-bar mode="indeterminate" /> }
      <mat-card-header><mat-card-title>Sign in</mat-card-title></mat-card-header>
      <mat-card-content>
        <form [formGroup]="form" (ngSubmit)="submit()" class="stack">
          @if (error()) { <p class="error">{{ error() }}</p> }
          <mat-form-field>
            <mat-label>Email</mat-label>
            <input matInput type="email" formControlName="email" autocomplete="email" />
            @if (form.controls.email.invalid) { <mat-error>Enter a valid email</mat-error> }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Password</mat-label>
            <input matInput type="password" formControlName="password" autocomplete="current-password" />
            @if (form.controls.password.invalid) { <mat-error>Required</mat-error> }
          </mat-form-field>
          <button mat-flat-button type="submit" [disabled]="loading()">Sign in</button>
          <p class="muted center">No account? <a routerLink="/register">Sign up</a></p>
        </form>
      </mat-card-content>
    </mat-card>
  `,
})
export class LoginPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private notify = inject(NotifyService);

  form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  loading = signal(false);
  error = signal('');

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.loading.set(true);
    this.error.set('');
    this.auth.login(email, password).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: (user) => {
        this.notify.ok(`Welcome, ${user.display_name}`);
        this.router.navigateByUrl(this.route.snapshot.queryParamMap.get('returnUrl') || '/people');
      },
      error: (e: Error) => this.error.set(e.message),
    });
  }
}
