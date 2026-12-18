import { Component, computed, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { filter, finalize, forkJoin, of, switchMap } from 'rxjs';
import { FieldsService } from '../core/api/fields.service';
import { GroupsService } from '../core/api/groups.service';
import { PersonsService } from '../core/api/persons.service';
import { PhotosService } from '../core/api/photos.service';
import { fromIsoDate, toIsoDate } from '../core/dates';
import { FieldDef, Group, Person, PersonInput } from '../core/models';
import { NotifyService } from '../core/notify.service';
import { Avatar } from '../shared/avatar';
import { askName } from '../shared/name-dialog';

const NEW_GROUP = '__new__';

/** One form for both a new person (/people/new) and editing (/people/:id/edit). */
@Component({
  selector: 'app-person-edit-page',
  imports: [ReactiveFormsModule, RouterLink, MatButtonModule, MatCardModule, MatDatepickerModule, MatFormFieldModule,
            MatIconModule, MatInputModule, MatProgressBarModule, MatSelectModule, Avatar],
  template: `
    @if (loading() || saving()) { <mat-progress-bar mode="indeterminate" class="top-progress" /> }
    <section class="page narrow">
      <div class="toolbar-row">
        <a mat-icon-button [routerLink]="id() ? ['/people', id()] : '/people'"><mat-icon>close</mat-icon></a>
        <h1 class="grow">{{ title() }}</h1>
      </div>

      @if (error()) { <p class="error">{{ error() }}</p> }

      @if (!loading()) {
        <form [formGroup]="form" (ngSubmit)="save()" class="stack">
          <mat-card appearance="outlined">
            <mat-card-content class="photo-row">
              <app-avatar [photo]="photo()" [name]="form.controls.first_name.value + ' ' + form.controls.surname.value"
                          [size]="88" />
              <div class="stack-tight">
                <button mat-stroked-button type="button" (click)="file.click()" [disabled]="uploading()">
                  <mat-icon>photo_camera</mat-icon>{{ uploading() ? 'Uploading…' : 'Change photo' }}
                </button>
                @if (photo()) { <button mat-button type="button" (click)="photo.set(null)">Remove photo</button> }
                <input #file type="file" accept="image/*" hidden (change)="upload(file)" />
              </div>
            </mat-card-content>
          </mat-card>

          <mat-card appearance="outlined">
            <mat-card-header><mat-card-title>Main info</mat-card-title></mat-card-header>
            <mat-card-content class="form-grid">
              <mat-form-field>
                <mat-label>First name</mat-label>
                <input matInput formControlName="first_name" maxlength="100" required />
                @if (form.controls.first_name.invalid) { <mat-error>Required</mat-error> }
              </mat-form-field>
              <mat-form-field>
                <mat-label>Surname</mat-label>
                <input matInput formControlName="surname" maxlength="100" required />
                @if (form.controls.surname.invalid) { <mat-error>Required</mat-error> }
              </mat-form-field>
              <mat-form-field>
                <mat-label>Goes by</mat-label>
                <input matInput formControlName="name" maxlength="100" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>Birthday</mat-label>
                <input matInput [matDatepicker]="picker" formControlName="birth_date" [max]="today" required />
                <mat-datepicker-toggle matIconSuffix [for]="picker" />
                <mat-datepicker #picker startView="multi-year" />
                @if (form.controls.birth_date.invalid) { <mat-error>Enter a past date</mat-error> }
              </mat-form-field>
              <mat-form-field>
                <mat-label>Group</mat-label>
                <mat-select formControlName="group_id" (selectionChange)="onGroup($event.value)">
                  @for (g of groups(); track g.id) { <mat-option [value]="g.id">{{ g.name }}</mat-option> }
                  <mat-option [value]="newGroup"><mat-icon>add</mat-icon>New group…</mat-option>
                </mat-select>
              </mat-form-field>
              <mat-form-field>
                <mat-label>Subtitle</mat-label>
                <input matInput formControlName="subtitle" maxlength="200" />
              </mat-form-field>
              <mat-form-field class="full">
                <mat-label>How we met</mat-label>
                <textarea matInput formControlName="met" rows="2" maxlength="2000"></textarea>
              </mat-form-field>
            </mat-card-content>
          </mat-card>

          <mat-card appearance="outlined">
            <mat-card-header><mat-card-title>Contacts</mat-card-title></mat-card-header>
            <mat-card-content class="form-grid">
              <mat-form-field><mat-label>Phone</mat-label><input matInput formControlName="phone" type="tel" maxlength="50" /></mat-form-field>
              <mat-form-field><mat-label>Telegram</mat-label><input matInput formControlName="telegram" placeholder="@username" maxlength="100" /></mat-form-field>
              <mat-form-field><mat-label>Instagram</mat-label><input matInput formControlName="instagram" placeholder="@username" maxlength="100" /></mat-form-field>
              <mat-form-field><mat-label>Other link</mat-label><input matInput formControlName="other_media" maxlength="300" /></mat-form-field>
            </mat-card-content>
          </mat-card>

          <mat-card appearance="outlined">
            <mat-card-header>
              <mat-card-title>Custom fields</mat-card-title>
            </mat-card-header>
            <mat-card-content class="form-grid" formGroupName="values">
              @for (f of fields(); track f.id) {
                <mat-form-field [class.full]="f.type === 'TEXT'">
                  <mat-label>{{ f.name }}</mat-label>
                  @switch (f.type) {
                    @case ('BOOLEAN') {
                      <mat-select [formControlName]="f.id">
                        <mat-option value="">—</mat-option>
                        <mat-option value="true">Yes</mat-option>
                        <mat-option value="false">No</mat-option>
                      </mat-select>
                    }
                    @case ('NUMBER') { <input matInput type="number" [formControlName]="f.id" /> }
                    @case ('DATE') { <input matInput type="date" [formControlName]="f.id" /> }
                    @default { <textarea matInput [formControlName]="f.id" rows="1" maxlength="2000"></textarea> }
                  }
                </mat-form-field>
              }
            </mat-card-content>
            <mat-card-actions>
              <button mat-button type="button" (click)="addField()"><mat-icon>add</mat-icon>Add field</button>
            </mat-card-actions>
          </mat-card>

          <div class="form-actions">
            <a mat-button [routerLink]="id() ? ['/people', id()] : '/people'">Cancel</a>
            <button mat-flat-button type="submit" [disabled]="saving() || uploading()">Save</button>
          </div>
        </form>
      }
    </section>
  `,
})
export class PersonEditPage {
  id = input<string>(); // from the URL; empty for a new person

  private persons = inject(PersonsService);
  private groupsApi = inject(GroupsService);
  private fieldsApi = inject(FieldsService);
  private photos = inject(PhotosService);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private notify = inject(NotifyService);
  private fb = inject(NonNullableFormBuilder);

  newGroup = NEW_GROUP;
  today = new Date();
  groups = signal<Group[]>([]);
  fields = signal<FieldDef[]>([]);
  photo = signal<string | null>(null);
  loading = signal(true);
  saving = signal(false);
  uploading = signal(false);
  error = signal('');
  title = computed(() => {
    const { first_name, surname } = this.names();
    return this.id() ? `${first_name} ${surname}`.trim() || 'Edit' : 'New person';
  });
  private names = signal({ first_name: '', surname: '' });
  private previousGroup = '';

  form = this.fb.group({
    first_name: ['', [Validators.required, Validators.maxLength(100)]],
    surname: ['', [Validators.required, Validators.maxLength(100)]],
    name: [''],
    birth_date: new FormControl<Date | null>(null, Validators.required),
    group_id: [''],
    met: [''],
    subtitle: [''],
    phone: [''],
    telegram: [''],
    instagram: [''],
    other_media: [''],
    values: new FormGroup<Record<string, FormControl<string>>>({}),
  });

  ngOnInit(): void {
    const id = this.id();
    forkJoin({
      groups: this.groupsApi.list(),
      fields: this.fieldsApi.list(),
      person: id ? this.persons.get(id) : of(null),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ groups, fields, person }) => {
          this.groups.set(groups);
          fields.forEach((f) => this.addControl(f));
          this.fields.set(fields);
          if (person) this.fill(person);
          else this.form.controls.group_id.setValue(groups.find((g) => g.is_default)?.id ?? '');
          this.previousGroup = this.form.controls.group_id.value;
        },
        error: (e: Error) => this.error.set(e.message),
      });
  }

  private addControl(f: FieldDef): void {
    this.form.controls.values.addControl(f.id, new FormControl('', { nonNullable: true }));
  }

  private fill(p: Person): void {
    this.names.set({ first_name: p.first_name, surname: p.surname });
    this.photo.set(p.photo);
    this.form.patchValue({
      first_name: p.first_name, surname: p.surname, name: p.name, birth_date: fromIsoDate(p.birth_date),
      group_id: p.group?.id ?? '', met: p.met, subtitle: p.subtitle, phone: p.phone ?? '',
      telegram: p.telegram ?? '', instagram: p.instagram ?? '', other_media: p.other_media ?? '',
      values: p.values,
    });
  }

  /** "New group…" in the list: create it right here, like in the phone app. */
  onGroup(value: string): void {
    if (value !== NEW_GROUP) {
      this.previousGroup = value;
      return;
    }
    this.form.controls.group_id.setValue(this.previousGroup);
    askName(this.dialog, { title: 'New group', label: 'Name' })
      .pipe(filter(Boolean), switchMap((r) => this.groupsApi.create(r.name)))
      .subscribe({
        next: (g) => {
          this.groups.update((list) => [...list, g]);
          this.form.controls.group_id.setValue(g.id);
          this.previousGroup = g.id;
          this.notify.ok('Group created');
        },
        error: (e: Error) => this.notify.error(e.message),
      });
  }

  addField(): void {
    askName(this.dialog, { title: 'New field', label: 'Name', withType: true })
      .pipe(filter(Boolean), switchMap((r) => this.fieldsApi.create(r.name, r.type)))
      .subscribe({
        next: (f) => {
          this.addControl(f);
          this.fields.update((list) => [...list, f]);
          this.notify.ok('Field added');
        },
        error: (e: Error) => this.notify.error(e.message),
      });
  }

  upload(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.uploading.set(true);
    this.photos.upload(file).pipe(finalize(() => this.uploading.set(false))).subscribe({
      next: (hash) => this.photo.set(hash),
      error: (e: Error) => this.notify.error(e.message || 'Photo upload failed'),
    });
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.notify.error('Fill in the required fields');
      return;
    }
    const v = this.form.getRawValue();
    const values: Record<string, string> = {};
    for (const [fieldId, value] of Object.entries(v.values)) {
      if (value !== null && String(value).trim() !== '') values[fieldId] = String(value).trim();
    }
    const input: PersonInput = { ...v, birth_date: toIsoDate(v.birth_date!), photo: this.photo(), values };

    const id = this.id();
    this.saving.set(true);
    (id ? this.persons.update(id, input) : this.persons.create(input))
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (p) => {
          this.notify.ok('Saved');
          this.router.navigate(['/people', p.id], { replaceUrl: true });
        },
        error: (e: Error) => this.error.set(e.message),
      });
  }
}
