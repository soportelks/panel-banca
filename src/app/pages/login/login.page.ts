import { HttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import {
  FormBuilder,
  FormControl,
  FormGroup,
  UntypedFormControl,
  UntypedFormGroup,
  Validators,
} from '@angular/forms';
import { NavigationExtras, Router } from '@angular/router';
import { AlertController, IonicSafeString, NavController } from '@ionic/angular';
import { AuthServiceService } from 'src/app/services/auth-service.service';

/**
 * Autor: José Alexis Martínez Bárcenas
 * Fecha: 26/05/2023
 * Descripcion: Componente para que un cliente inicie sesión
 * @version 2.0
 */

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
})
export class LoginPage {
  isPasswordVisible: boolean;
  formCliente: FormGroup;
  code: number | null = null;
  message: string = '';
  resendDisabled: boolean = true;
  timer: any;
  timeLeft: number = 120;
  alertInstance: HTMLIonAlertElement | null = null;
  incorrectMessage: string = '';
  tokenSolicitudLogin: string = '';
  telefonoPendiente: string = '';

  /**
   * Validacion para los campos
   */
  validaciones = {
    telefono: [
      { type: 'required', message: 'Campo requerido.' },
      {
        type: 'pattern',
        message: 'El formato debe ser 1234567890.',
      },
    ],
    contrasena: [{ type: 'required', message: 'Ingresa tu contraseña' }]
  };

  constructor(
    private formBuilder: FormBuilder,
    private http: HttpClient,
    private router: Router,
    private alertController: AlertController,
    private authService: AuthServiceService,
    private navCtrl: NavController
  ) {
    this.isPasswordVisible = false;

    // Inicializa el formulario del cliente y sus validaciones.
    this.formCliente = this.formBuilder.group({
      numeroTelefono: new FormControl('', [
        Validators.required,
        Validators.pattern('[0-9]{10}'),
      ]),
      contrasenaCliente: new FormControl('', [Validators.required])
    });
  }

  /**
   * Metodo que muestra u oculta la contraseña
   * @returns void
   */
  togglePasswordVisibility() {
    this.isPasswordVisible = !this.isPasswordVisible;
  }

  /**
   * Metodo que verifica que el cliente exista en la base de datos
   * @returns void
   */
  searchClient() {
    if (this.formCliente.invalid) {
      this.validateAllFormFields(this.formCliente);
      return;
    }

    const telCliente = this.formCliente.get('numeroTelefono')?.value;
    const contrasenaCliente = this.formCliente.get('contrasenaCliente')?.value;

    this.authService.login(telCliente, contrasenaCliente).subscribe({
      next: async (resp: any) => {
        if (resp.codigo === 0 && resp.requiereOtp && resp.info?.tokenSolicitud) {
          this.telefonoPendiente = telCliente.trim();
          this.tokenSolicitudLogin = resp.info.tokenSolicitud;

          const otpVerified = await this.esperarOtpLogin(
            resp.info.destinatarioEnmascarado || '',
            resp.info.expiracionSegundos
          );

          if (!otpVerified) {
            this.telefonoPendiente = '';
            this.tokenSolicitudLogin = '';
            this.limpiarSesionLocal();
            return;
          }
          this.formCliente.reset();
          this.navCtrl.navigateRoot(['/inicio'], { replaceUrl: true });
        } else if (resp.codigo === 0 && resp.info?.token) {
          localStorage.setItem('token', resp.info.token);
          localStorage.setItem('datosCliente', JSON.stringify(resp.info.usuario));
          this.formCliente.reset();
          this.navCtrl.navigateRoot(['/inicio'], { replaceUrl: true });
        } else {
          const alert = await this.alertController.create({
            message: resp.mensaje || 'Teléfono o contraseña incorrectos',
            buttons: ['OK']
          });
          await alert.present();
        }
      },
      error: async (err) => {
        const alert = await this.alertController.create({
          message: err?.error?.mensaje || 'Teléfono o contraseña incorrectos',
          buttons: ['OK']
        });
        await alert.present();
      }
    });
  }


  /**
   * Valida Cada atributo del formulario
   * @param formGroup - Recibe cualquier tipo de FormGroup
   */
  validateAllFormFields(formGroup: UntypedFormGroup) {
    Object.keys(formGroup.controls).forEach((field) => {
      const control = formGroup.get(field);
      if (control instanceof UntypedFormControl) {
        control.markAsTouched({ onlySelf: true });
      } else if (control instanceof UntypedFormGroup) {
        this.validateAllFormFields(control);
      }
    });
  }

  esperarOtpLogin(destinoEnmascarado: string, expiracionSegundos?: number): Promise<boolean> {
    return new Promise((resolve) => {
      this.message = 'Código enviado al correo.';
      this.incorrectMessage = '';
      this.resendDisabled = true;
      this.timeLeft = expiracionSegundos ? Math.floor(expiracionSegundos) : 120;
      this.startTimer();
      this.openOtpModal(destinoEnmascarado, resolve);
    });
  }


  startTimer() {
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.timeLeft--;
      if (this.timeLeft <= 0) {
        clearInterval(this.timer);
        this.resendDisabled = false;
      }
      this.updateAlertMessage();
    }, 1000);
  }

  async openOtpModal(email: string, resolve: (value: boolean | PromiseLike<boolean>) => void) {
    this.incorrectMessage = '';
    this.alertInstance = await this.alertController.create({
      header: 'Verificación de Seguridad',
      subHeader: 'Código OTP enviado',
      cssClass: 'otp-custom-alert',
      backdropDismiss: false,
      message: new IonicSafeString(this.getOtpMessageHtml()),
      inputs: [
        {
          name: 'otpCode',
          type: 'number',
          placeholder: '• • • • • •',
          attributes: {
            maxlength: 6,
            autocomplete: 'one-time-code',
            inputmode: 'numeric'
          }
        }
      ],
      buttons: [
        {
          text: 'Cancelar',
          role: 'cancel',
          cssClass: 'alert-btn-cancel',
          handler: () => {
            clearInterval(this.timer);
            resolve(false); // Usuario canceló
          }
        },
        {
          text: 'Verificar Código',
          cssClass: 'alert-btn-confirm',
          handler: async (data) => {
            const isValid = await this.verifyOtp(email, data.otpCode);
            if (isValid) {
              resolve(true);
            }
            return isValid;
          }
        }
      ]
    });

    await this.alertInstance.present();
    this.updateAlertMessage();
  }

  getOtpMessageHtml(): string {
    const min = Math.floor(this.timeLeft / 60);
    const sec = this.timeLeft % 60;
    const formatted = `${min}:${sec < 10 ? '0' : ''}${sec}`;

    return `
      <div class="otp-dialog-body">
        <p class="otp-info-text">
          Hemos enviado un código de 6 dígitos a tu correo registrado.
        </p>
        <div class="otp-countdown-badge ${this.timeLeft <= 20 ? 'urgent' : ''}">
          <span class="timer-clock">⏱️</span>
          <span>Tiempo restante: <strong>${formatted}</strong></span>
        </div>
        ${this.incorrectMessage ? `<div class="otp-alert-error">${this.incorrectMessage}</div>` : ''}
      </div>
    `;
  }

  updateAlertMessage() {
    const html = this.getOtpMessageHtml();
    if (this.alertInstance) {
      this.alertInstance.message = new IonicSafeString(html);
    }
    const messageEl = document.querySelector('.otp-custom-alert .alert-message');
    if (messageEl) {
      messageEl.innerHTML = html;
    }
  }

  verifyOtp(_email: string, code: number) {
    return new Promise<boolean>((resolve) => {
      if (code !== null && code !== undefined && `${code}`.trim() !== '') {
        this.authService.verificarLoginOtp(
          this.telefonoPendiente,
          `${code}`.trim(),
          this.tokenSolicitudLogin
        ).subscribe({
          next: (res) => {
            if (res.valido && res.info?.token) {
              localStorage.setItem('token', res.info.token);
              localStorage.setItem('datosCliente', JSON.stringify(res.info.usuario));
              this.message = 'Código correcto. Autenticación exitosa.';
              clearInterval(this.timer);
              resolve(true);
            } else {
              this.message = res.mensaje || 'Código incorrecto. Puedes intentarlo de nuevo.';
              this.incorrectMessage = res.mensaje || 'Código incorrecto. Inténtalo nuevamente.';
              if (res.codigo === 2 && this.alertInstance) {
                clearInterval(this.timer);
                this.alertInstance.dismiss();
                resolve(false);
                return;
              }
              this.resendDisabled = false;
              this.updateAlertMessage();
              resolve(false);
            }
          },
          error: (err) => {
            this.incorrectMessage = err?.error?.mensaje || 'Error al validar el código. Inténtalo nuevamente.';
            this.updateAlertMessage();
            resolve(false);
          }
        });
      } else {
        this.incorrectMessage = 'Ingresa un código de verificación válido.';
        this.updateAlertMessage();
        resolve(false);
      }
    });
  }

  cerrarSesion() {
    const token = localStorage.getItem('token');

    if (!token) {
      this.limpiarSesionLocal();
      return;
    }

    this.authService.logout().subscribe({
      next: () => {
        this.limpiarSesionLocal();
      },
      error: () => {
        this.limpiarSesionLocal();
      }
    });
  }

  private limpiarSesionLocal() {
    localStorage.clear();
    this.navCtrl.navigateRoot(['/login'], { replaceUrl: true });
  }

  clearCookies() {
    document.cookie.split(";").forEach((cookie) => {
      const [name] = cookie.split("=");
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=${window.location.hostname}`;
    });
  }
}
