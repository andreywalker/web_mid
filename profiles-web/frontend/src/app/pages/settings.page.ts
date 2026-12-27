import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable, filter, switchMap } from 'rxjs';
import { FieldsService } from '../core/api/fields.service';
import { GroupsService } from '../core/api/groups.service';
import { FieldDef, Group } from '../core/models';
import { NotifyService } from '../core/notify.service';
import { ThemeMode, ThemeService } from '../core/theme.service';
import { confirmAction } from '../shared/confirm-dialog';
import { FIELD_TYPES, askName } from '../shared/name-dialog';

/** Theme, groups and custom fields (the same sections as the phone's Settings). */
@Component({
  selector: 'app-settings-page',
  imports: [MatButtonModule, MatButtonToggleModule, MatCardModule, MatIconModule, MatListModule, MatTooltipModule],
  template: `
    <section class="page narrow stack">
      <h1>Settings</h1>

      <mat-card appearance="outlined">
        <mat-card-header><mat-card-title>Theme</mat-card-title></mat-card-header>
        <mat-card-content>
          <mat-button-toggle-group [value]="theme.mode()" (change)="theme.mode.set($any($event.value))">
            @for (m of modes; track m.value) {
              <mat-button-toggle [value]="m.value"><mat-icon>{{ m.icon }}</mat-icon> {{ m.label }}</mat-button-toggle>
            }
          </mat-button-toggle-group>
        </mat-card-content>
      </mat-card>

      <mat-card appearance="outlined">
        <mat-card-header><mat-card-title>Groups</mat-card-title></mat-card-header>
        <mat-card-content>
          <mat-list>
            @for (g of groups(); track g.id) {
              <mat-list-item>
                <span matListItemTitle>{{ g.name }}</span>
                <span matListItemLine class="muted">{{ g.person_count }} {{ g.person_count === 1 ? 'person' : 'people' }}</span>
                <div matListItemMeta class="row-actions">
                  @if (g.is_default) {
                    <mat-icon matTooltip="Default group. Can't be changed">lock</mat-icon>
                  } @else {
                    <button mat-icon-button (click)="renameGroup(g)" matTooltip="Rename"><mat-icon>edit</mat-icon></button>
                    <button mat-icon-button (click)="deleteGroup(g)" matTooltip="Delete"><mat-icon>delete</mat-icon></button>
                  }
                </div>
              </mat-list-item>
            }
          </mat-list>
        </mat-card-content>
        <mat-card-actions><button mat-button (click)="addGroup()"><mat-icon>add</mat-icon>Add group</button></mat-card-actions>
      </mat-card>

      <mat-card appearance="outlined">
        <mat-card-header><mat-card-title>Custom fields</mat-card-title></mat-card-header>
        <mat-card-content>
          <mat-list>
            @for (f of fields(); track f.id) {
              <mat-list-item>
                <span matListItemTitle>{{ f.name }}</span>
                <span matListItemLine class="muted">{{ typeLabel(f) }}</span>
                <div matListItemMeta class="row-actions">
                  <button mat-icon-button (click)="editField(f)" matTooltip="Edit"><mat-icon>edit</mat-icon></button>
                  @if (f.deletable) {
                    <button mat-icon-button (click)="deleteField(f)" matTooltip="Delete"><mat-icon>delete</mat-icon></button>
                  } @else {
                    <mat-icon matTooltip="Built-in field. Can't be deleted">lock</mat-icon>
                  }
                </div>
              </mat-list-item>
            }
          </mat-list>
        </mat-card-content>
        <mat-card-actions><button mat-button (click)="addField()"><mat-icon>add</mat-icon>Add field</button></mat-card-actions>
      </mat-card>
    </section>
  `,
})
export class SettingsPage {
  theme = inject(ThemeService);
  private groupsApi = inject(GroupsService);
  private fieldsApi = inject(FieldsService);
  private dialog = inject(MatDialog);
  private notify = inject(NotifyService);

  modes: { value: ThemeMode; label: string; icon: string }[] = [
    { value: 'system', label: 'System', icon: 'brightness_auto' },
    { value: 'light', label: 'Light', icon: 'light_mode' },
    { value: 'dark', label: 'Dark', icon: 'dark_mode' },
  ];
  groups = signal<Group[]>([]);
  fields = signal<FieldDef[]>([]);

  constructor() {
    this.loadGroups();
    this.loadFields();
  }

  typeLabel(f: FieldDef): string {
    return FIELD_TYPES.find((t) => t.value === f.type)?.label ?? f.type;
  }

  private loadGroups(): void {
    this.groupsApi.list().subscribe({ next: (g) => this.groups.set(g), error: (e: Error) => this.notify.error(e.message) });
  }

  private loadFields(): void {
    this.fieldsApi.list().subscribe({ next: (f) => this.fields.set(f), error: (e: Error) => this.notify.error(e.message) });
  }

  /** Runs a request, then shows a message and reloads the list. */
  private run(request: Observable<unknown>, message: string, reload: () => void): void {
    request.subscribe({
      next: () => {
        this.notify.ok(message);
        reload();
      },
      error: (e: Error) => this.notify.error(e.message),
    });
  }

  addGroup(): void {
    askName(this.dialog, { title: 'New group', label: 'Name' }).pipe(filter(Boolean))
      .subscribe((r) => this.run(this.groupsApi.create(r.name), 'Group created', () => this.loadGroups()));
  }

  renameGroup(g: Group): void {
    askName(this.dialog, { title: 'Rename group', label: 'Name', value: g.name }).pipe(filter(Boolean))
      .subscribe((r) => this.run(this.groupsApi.rename(g.id, r.name), 'Group renamed', () => this.loadGroups()));
  }

  deleteGroup(g: Group): void {
    confirmAction(this.dialog, { title: `Delete "${g.name}"?`, message: 'Its people move to "No group".' })
      .pipe(filter(Boolean))
      .subscribe(() => this.run(this.groupsApi.delete(g.id), 'Group deleted', () => this.loadGroups()));
  }

  addField(): void {
    askName(this.dialog, { title: 'New field', label: 'Name', withType: true }).pipe(filter(Boolean))
      .subscribe((r) => this.run(this.fieldsApi.create(r.name, r.type), 'Field added', () => this.loadFields()));
  }

  editField(f: FieldDef): void {
    askName(this.dialog, { title: 'Edit field', label: 'Name', value: f.name, withType: true, type: f.type })
      .pipe(filter(Boolean))
      .subscribe((r) =>
        this.run(this.fieldsApi.update(f.id, { name: r.name, type: r.type }), 'Field saved', () => this.loadFields()),
      );
  }

  deleteField(f: FieldDef): void {
    confirmAction(this.dialog, { title: `Delete "${f.name}"?`, message: 'Its values are removed from every person.' })
      .pipe(filter(Boolean), switchMap(() => this.fieldsApi.delete(f.id)))
      .subscribe({
        next: () => {
          this.notify.ok('Field deleted');
          this.loadFields();
        },
        error: (e: Error) => this.notify.error(e.message),
      });
  }
}
