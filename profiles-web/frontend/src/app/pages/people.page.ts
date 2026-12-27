import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, filter, map, of, switchMap, tap } from 'rxjs';
import { GroupsService } from '../core/api/groups.service';
import { PersonsService } from '../core/api/persons.service';
import { daysLabel } from '../core/dates';
import { Group, Page, Person } from '../core/models';
import { NotifyService } from '../core/notify.service';
import { Avatar } from '../shared/avatar';
import { askName } from '../shared/name-dialog';

export const SORTS = [
  { value: 'name', label: 'Name A–Z' },
  { value: '-name', label: 'Name Z–A' },
  { value: 'birthday', label: 'Next birthday' },
  { value: 'age', label: 'Youngest first' },
  { value: '-age', label: 'Oldest first' },
  { value: 'recent', label: 'Recently changed' },
];
const PAGE_SIZES = [10, 20, 50];

/** Main screen: group tabs (+ to add a group), sorting and pages; search is in the top bar.
 *  Everything is kept in the URL (?group=&q=&sort=&page=&size=), so a reload shows the same list. */
@Component({
  selector: 'app-people-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, MatMenuModule, MatPaginatorModule,
            MatTabsModule, MatTooltipModule, Avatar],
  template: `
    <section class="page">
      <div class="tabs-row">
        <nav mat-tab-nav-bar [tabPanel]="panel" mat-stretch-tabs="false" class="group-tabs">
          <a mat-tab-link [active]="!query().group" (click)="go({ group: null, page: null })">All</a>
          @for (g of groups(); track g.id) {
            <a mat-tab-link [active]="query().group === g.id" (click)="go({ group: g.id, page: null })">
              {{ g.name }}&nbsp;<span class="tab-count">{{ g.person_count }}</span>
            </a>
          }
          <a mat-tab-link [active]="false" (click)="addGroup()" matTooltip="New group" aria-label="New group">
            <mat-icon>add</mat-icon>
          </a>
        </nav>
        <button mat-icon-button [matMenuTriggerFor]="sortMenu" [matTooltip]="'Sort: ' + sortLabel()">
          <mat-icon>sort</mat-icon>
        </button>
        <mat-menu #sortMenu="matMenu">
          @for (s of sorts; track s.value) {
            <button mat-menu-item (click)="go({ sort: s.value === 'name' ? null : s.value, page: null })">
              <mat-icon>{{ query().sort === s.value ? 'check' : '' }}</mat-icon>{{ s.label }}
            </button>
          }
        </mat-menu>
      </div>

      <mat-tab-nav-panel #panel>
        @if (query().q) {
          <p class="muted small search-note">Results for "{{ query().q }}"</p>
        }
        @if (error()) { <p class="error">{{ error() }}</p> }
        @if (result(); as r) {
          @if (r.total === 0) {
            <div class="empty">
              <mat-icon>person_search</mat-icon>
              <p>{{ emptyText() }}</p>
              @if (!query().q) { <a mat-flat-button routerLink="/people/new">Add a person</a> }
            </div>
          } @else {
            <div class="list">
              @for (p of r.items; track p.id) {
                <a class="person-row" [routerLink]="['/people', p.id]">
                  <app-avatar [photo]="p.photo" [name]="p.first_name + ' ' + p.surname" />
                  <div class="grow">
                    <div class="title">{{ p.first_name }} {{ p.surname }}</div>
                    <div class="muted small">{{ p.subtitle || p.group?.name }}</div>
                  </div>
                  <div class="right">
                    <div class="age">{{ p.age }}</div>
                    <div class="muted small">{{ days(p.days_until_birthday) }}</div>
                  </div>
                </a>
              }
            </div>
            <mat-paginator [length]="r.total" [pageIndex]="r.page - 1" [pageSize]="r.page_size"
                           [pageSizeOptions]="pageSizes" (page)="onPage($event)" />
          }
        }
      </mat-tab-nav-panel>
    </section>

    <a mat-fab extended class="fab" routerLink="/people/new"><mat-icon>person_add</mat-icon>New person</a>
  `,
})
export class PeoplePage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private persons = inject(PersonsService);
  private groupsApi = inject(GroupsService);
  private dialog = inject(MatDialog);
  private notify = inject(NotifyService);

  sorts = SORTS;
  pageSizes = PAGE_SIZES;
  days = daysLabel;

  groups = signal<Group[]>([]);
  result = signal<Page<Person> | null>(null);
  loading = signal(true);
  error = signal('');

  /** The list settings, read from the URL. */
  query = toSignal(
    this.route.queryParamMap.pipe(
      map((p) => ({
        group: p.get('group') ?? '',
        q: p.get('q') ?? '',
        sort: SORTS.some((s) => s.value === p.get('sort')) ? p.get('sort')! : 'name',
        page: Math.max(1, Number(p.get('page')) || 1),
        size: PAGE_SIZES.includes(Number(p.get('size'))) ? Number(p.get('size')) : 10,
      })),
    ),
    { requireSync: true },
  );

  sortLabel = computed(() => SORTS.find((s) => s.value === this.query().sort)!.label);

  emptyText = computed(() => {
    const q = this.query();
    if (q.q) return `Nothing found for "${q.q}"`;
    if (q.group) return 'No people in this group';
    return 'No people yet';
  });

  constructor() {
    this.loadGroups();

    // reload the list every time the URL changes
    this.route.queryParamMap
      .pipe(
        map(() => this.query()),
        tap(() => this.loading.set(true)),
        switchMap((q) =>
          this.persons.list({ search: q.q, group_id: q.group, sort: q.sort, page: q.page, page_size: q.size }).pipe(
            catchError((e: Error) => {
              this.error.set(e.message);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((r) => {
        if (r) this.error.set('');
        this.result.set(r);
        this.loading.set(false);
      });
  }

  private loadGroups(): void {
    this.groupsApi.list().subscribe({
      next: (g) => this.groups.set(g),
      error: (e: Error) => this.notify.error(e.message),
    });
  }

  /** The "+" tab: create a group and open it, like in the phone app. */
  addGroup(): void {
    askName(this.dialog, { title: 'New group', label: 'Name' })
      .pipe(filter(Boolean), switchMap((r) => this.groupsApi.create(r.name)))
      .subscribe({
        next: (g) => {
          this.notify.ok('Group created');
          this.loadGroups();
          this.go({ group: g.id, page: null });
        },
        error: (e: Error) => this.notify.error(e.message),
      });
  }

  /** Changes some URL parameters (null removes one). */
  go(params: Params): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: params, queryParamsHandling: 'merge' });
  }

  onPage(e: PageEvent): void {
    this.go({ page: e.pageIndex ? e.pageIndex + 1 : null, size: e.pageSize === 10 ? null : e.pageSize });
  }
}
