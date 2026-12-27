import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink, MatButtonModule],
  template: `
    <section class="page empty">
      <h1>Page not found</h1>
      <a mat-flat-button routerLink="/">Home</a>
    </section>
  `,
})
export class NotFoundPage {}
