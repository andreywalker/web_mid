import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Observable } from 'rxjs';
import { FieldType } from '../core/models';

export interface NameData {
  title: string;
  label: string;
  value?: string;
  withType?: boolean; // custom fields also have a type
  type?: FieldType;
}

export interface NameResult {
  name: string;
  type: FieldType;
}

export const FIELD_TYPES: { value: FieldType; label: string }[] = [
  { value: 'TEXT', label: 'Text' },
  { value: 'NUMBER', label: 'Number' },
  { value: 'DATE', label: 'Date' },
  { value: 'BOOLEAN', label: 'Yes / No' },
];

/** Asks for a name (new group, new field, rename). */
@Component({
  selector: 'app-name-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    <!-- [formGroup] lets Angular handle the submit (no page reload, no browser bubbles) -->
    <form [formGroup]="form" (ngSubmit)="save()">
      <h2 mat-dialog-title>{{ data.title }}</h2>
      <mat-dialog-content class="dialog-body">
        <mat-form-field>
          <mat-label>{{ data.label }}</mat-label>
          <input matInput [formControl]="name" maxlength="100" cdkFocusInitial autocomplete="off" />
          @if (name.touched && name.hasError('required')) { <mat-error>Enter a name</mat-error> }
        </mat-form-field>
        @if (data.withType) {
          <mat-form-field>
            <mat-label>Type</mat-label>
            <mat-select [formControl]="type">
              @for (t of types; track t.value) { <mat-option [value]="t.value">{{ t.label }}</mat-option> }
            </mat-select>
          </mat-form-field>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit">Save</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class NameDialog {
  data = inject<NameData>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<NameDialog, NameResult>);
  types = FIELD_TYPES;
  name = new FormControl(this.data.value ?? '', { nonNullable: true, validators: [Validators.required] });
  type = new FormControl<FieldType>(this.data.type ?? 'TEXT', { nonNullable: true });
  form = new FormGroup({ name: this.name, type: this.type });

  save(): void {
    const name = this.name.value.trim();
    if (!name) {
      this.name.setValue('');
      this.name.markAsTouched();
      return;
    }
    this.ref.close({ name, type: this.type.value });
  }
}

export function askName(dialog: MatDialog, data: NameData): Observable<NameResult | undefined> {
  return dialog.open(NameDialog, { data, width: '420px', maxWidth: '92vw' }).afterClosed();
}
