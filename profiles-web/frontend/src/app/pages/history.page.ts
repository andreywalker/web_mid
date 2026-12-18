import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, map, of, switchMap, tap } from 'rxjs';
import { HistoryService } from '../core/api/history.service';
import { HistoryEntry, Page } from '../core/models';

const PAGE_SIZE = 20;

/** Changes of the last 30 days from the web and from phones. Page number is in the URL (?page=). */
@Component({
  selector: 'app-history-page',
  imports: [DatePipe, RouterLink, MatCardModule, MatIconModule, MatPaginatorModule, MatProgressBarModule, MatTooltipModule],
  template: `
    @if (loading()) { <mat-progress-bar mode="indeterminate" class="top-progress" /> }
    <section class="page narrow">
      <h1>History</h1>
      <p class="muted">Last 30 days, from all devices</p>
      @if (error()) { <p class="error">{{ error() }}</p> }
      @if (result(); as r) {
        @if (r.total === 0) {
          <div class="empty"><mat-icon>history</mat-icon><p>No changes yet</p></div>
        }
        <div class="stack">
          @for (e of r.items; track e.id) {
            <mat-card appearance="outlined">
              <mat-card-content class="history-entry">
                <mat-icon [matTooltip]="e.source === 'web' ? 'Web' : 'Phone'">{{ e.source === 'web' ? 'language' : 'smartphone' }}</mat-icon>
                <div class="grow">
                  @for (c of e.changes; track $index) {
                    <div>
                      <span class="action {{ c.action }}">{{ actions[c.action] }}</span>
                      {{ kinds[c.kind] }}
                      @if (c.kind === 'person' && c.action !== 'deleted') {
                        <a [routerLink]="['/people', c.id]">{{ c.label }}</a>
                      } @else { <b>{{ c.label }}</b> }
                    </div>
                  }
                </div>
                <span class="muted small">{{ e.time | date: 'd MMM, HH:mm' }}</span>
              </mat-card-content>
            </mat-card>
          }
        </div>
        @if (r.total > pageSize) {
          <mat-paginator [length]="r.total" [pageIndex]="r.page - 1" [pageSize]="pageSize" [hidePageSize]="true"
                         (page)="onPage($event)" />
        }
      }
    </section>
  `,
})
export class HistoryPage {
  private api = inject(HistoryService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  pageSize = PAGE_SIZE;
  actions = { created: 'Created', edited: 'Edited', deleted: 'Deleted' };
  kinds = { person: 'person', group: 'group', field: 'field' };
  result = signal<Page<HistoryEntry> | null>(null);
  loading = signal(true);
  error = signal('');

  constructor() {
    this.route.queryParamMap
      .pipe(
        map((p) => Math.max(1, Number(p.get('page')) || 1)),
        tap(() => this.loading.set(true)),
        switchMap((page) =>
          this.api.list(page, PAGE_SIZE).pipe(
            catchError((e: Error) => {
              this.error.set(e.message);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((r) => {
        this.result.set(r);
        this.loading.set(false);
      });
  }

  onPage(e: PageEvent): void {
    this.router.navigate([], { queryParams: { page: e.pageIndex ? e.pageIndex + 1 : null } });
  }
}
