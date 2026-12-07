import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AlertController, LoadingController } from '@ionic/angular';
import { instituciones } from 'src/app/catalogos/instituciones';
import { tipopago } from 'src/app/catalogos/tipo_pago';
import { tipo_traspasos } from 'src/app/catalogos/tipos_traspasos';
import { SpeiService } from 'src/app/services/spei.service';
import { TesoreriaService } from 'src/app/services/tesoreria.service';
import { CodigoSeguridadService } from 'src/app/services/codigo-seguridad.service';
import { environment } from 'src/environments/environment';

@Component({
  selector: 'app-traspaso',
  templateUrl: './traspaso.page.html',
  styleUrls: ['./traspaso.page.scss'],
})
export class TraspasoPage implements OnInit {
  datosCliente: any;
  segmentValue: string = '1';
  formOrden!: FormGroup;
  formTraspaso!: FormGroup;
  empresa = environment.empresa;
  fechaOperacion: string = "";
  institucionesList = instituciones;
  tiposTraspasosList = tipo_traspasos;
  tipoPagoList = tipopago;
  clientes: string | undefined;
  timer: any;
  timeLeft: number = 120;
  alertInstance: HTMLIonAlertElement | null = null;
  incorrectMessage: string = '';
  tokenSolicitudSeguridad: string = '';
  tokenAutorizacionSeguridad: string = '';
  datosSaldo: any = {
    codigo: 0,
    info: { saldo: 0 },
    mensaje: '',
  };

  datosSaldoParteSocial: any = {
    codigo: 0,
    info: { saldo: 0 },
    mensaje: '',
  };
  ordenate: any = {
    cuentaOrdenante: "646180606500000000",
    nombreOrdenante: "CAJA_RDAM",
    rfcCurpOrdenante: "CRP240624C11",
    tipoCuentaOrdenante: "40",
    institucionOperante: "00000",
    cveCliente: "01",
  };

  customSelectOptions: any = {
    header: 'Selecciona el Tipo de Traspaso',
    subHeader: 'Subcuentas de ahorro e inversión',
    cssClass: 'custom-bank-action-sheet'
  };

  constructor(
    private formBuilder: FormBuilder,
    private spei: SpeiService,
    private alertCtrl: AlertController,
    private loadingCtrl: LoadingController,
    private cdr: ChangeDetectorRef,
    private teso: TesoreriaService,
    private router: Router,
    private codigoSeguridadService: CodigoSeguridadService,
  ) {
    this.formOrden = this.formBuilder.group({
      tipos_traspaso: ['', Validators.required],
      monto: [
        '',
        [
          Validators.required,
          Validators.min(0.01),
          Validators.pattern('^[0-9]+(\.[0-9]+)?$') // Acepta cualquier cantidad de decimales
        ]
      ]
    });
    this.formTraspaso = this.formBuilder.group({
      cuentaBeneficiario: [
        '',
        [
          Validators.required,
          Validators.pattern('^[A-Za-z0-9-]{1,18}$'),  // Acepta entre 1 y 18 dígitos numéricos
          Validators.minLength(1),                     // Longitud mínima 1
          Validators.maxLength(18)                     // Longitud máxima 18
        ],
      ],
      tipos_traspaso: ['', Validators.required],
      monto: [
        '',
        [
          Validators.required,
          Validators.min(0.01),
          Validators.pattern('^[0-9]+(\.[0-9]+)?$') // Acepta cualquier cantidad de decimales
        ]
      ]
    });

    const storedData = localStorage.getItem('datosCliente');
    if (storedData) {
      this.datosCliente = JSON.parse(storedData);
    }
    this.cargarSaldoDeStorage();

    window.addEventListener('saldoActualizado', (e: any) => {
      if (e?.detail?.saldo !== undefined) {
        this.aplicarSaldo(e.detail.saldo);
      }
    });
  }

  cargarSaldoDeStorage() {
    const saldoGuardado = localStorage.getItem('ultimoSaldoConocido');
    if (saldoGuardado !== null && !isNaN(parseFloat(saldoGuardado))) {
      this.aplicarSaldo(parseFloat(saldoGuardado));
    }
  }

  aplicarSaldo(saldoNum: number) {
    if (!this.datosSaldo) {
      this.datosSaldo = { codigo: 0, info: { saldo: saldoNum }, mensaje: '' };
    } else if (!this.datosSaldo.info) {
      this.datosSaldo.info = { saldo: saldoNum };
    } else {
      this.datosSaldo.info.saldo = saldoNum;
    }
  }

  ionViewWillEnter() {
    const storedData = localStorage.getItem('datosCliente');
    if (storedData) {
      this.datosCliente = JSON.parse(storedData);
    }
    this.llenarOrdenanteDesdeStorage();
    this.cargarSaldoDeStorage();
    this.searchSaldoCliente();
    this.searchSaldoClienteSocial();
    this.getFechaOperacion();
  }

  ngOnInit() {
    const storedData = localStorage.getItem('datosCliente');
    if (storedData) {
      this.datosCliente = JSON.parse(storedData);
    }
    this.llenarOrdenanteDesdeStorage();
    this.cargarSaldoDeStorage();
    this.searchSaldoCliente();
    this.searchSaldoClienteSocial();
    this.getFechaOperacion();
  }

  searchSaldoCliente() {
    if (!this.datosCliente?.numero_cliente) {
      const storedData = localStorage.getItem('datosCliente');
      if (storedData) {
        this.datosCliente = JSON.parse(storedData);
      }
    }
    if (!this.datosCliente?.numero_cliente) return;

    const json = {
      datos: {
        numero_cliente: this.datosCliente.numero_cliente
      },
      accion: 1,
    };

    this.teso.saldoCliente(json).subscribe({
      next: (resp: any) => {
        const saldoOriginal = parseFloat(resp.info?.saldo ?? '0') || 0;

        this.teso.getDatosComiciones({ numero_cliente: this.datosCliente.numero_cliente }).subscribe({
          next: (comicionesResp: any) => {
            let saldoMinimo = 0;
            const comisionData = comicionesResp?.info?.[0];

            if (comisionData && comisionData.estatus === true) {
              saldoMinimo = parseFloat(comisionData.saldo_minimo ?? '0') || 0;
            }

            const saldoReal = saldoOriginal - saldoMinimo;
            localStorage.setItem('ultimoSaldoConocido', saldoReal.toString());
            window.dispatchEvent(new CustomEvent('saldoActualizado', { detail: { saldo: saldoReal } }));

            this.aplicarSaldo(saldoReal);
            this.datosSaldo.codigo = resp.codigo;
            this.datosSaldo.mensaje = resp.mensaje;
          },
          error: (err) => {
            console.error('Error al obtener las comisiones del cliente', err);
            localStorage.setItem('ultimoSaldoConocido', saldoOriginal.toString());
            window.dispatchEvent(new CustomEvent('saldoActualizado', { detail: { saldo: saldoOriginal } }));
            this.aplicarSaldo(saldoOriginal);
          }
        });
      },
      error: (err) => {
        console.error('Error al obtener el saldo del cliente', err);
        this.router.navigate(['/inicio']);
      }
    });
  }

  /**
 * Metodo que busca el saldo del cliente
 * @returns void
 */
  searchSaldoClienteSocial() {
    let accion: number = 2;
    const tipoTraspasoSeleccionado = this.formOrden.get('tipos_traspaso')?.value || this.formTraspaso.get('tipos_traspaso')?.value;

    switch (tipoTraspasoSeleccionado) {
      case '0001':
        accion = 2;
        break;
      case '0002':
        accion = 3;
        break;
      case '0003':
        accion = 3;
        break;
      case '0004':
        accion = 4;
        break;
      default:
        accion = 2;
    }

    const json = {
      datos: {
        numero_cliente: this.datosCliente.numero_cliente
      },
      accion: accion,
    };

    this.teso.saldoCliente(json).subscribe({
      next: (resp: any) => {
        this.datosSaldoParteSocial = {
          codigo: resp.codigo,
          info: resp.info,
          mensaje: resp.mensaje,
        };
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.router.navigate(['/inicio']);
      }
    });
  }

  searchCLAVE(cuenta: any) {
    const json = {
      datos: {
        cve_cliente: cuenta,
      }
    };

    this.teso.getClaveCliente(json).subscribe({
      next: (resp) => {
        if (resp.codigo === '0') {
          const cliente = resp.info[0].cve_cliente.replace(/^TIJ-0+|-[A-Z]+$/g, '');
          this.clientes = cliente;
        } else {
          this.formTraspaso.patchValue({ cuentaBeneficiario: '' });
          this.presentAlert('Cliente para hacer el traspaso incorrecto');
        }
      },
      error: () => {
        this.formTraspaso.patchValue({ cuentaBeneficiario: '' });
        this.presentAlert('Los datos de este cliente no están disponibles en este momento');
      }
    });
  }


  llenarOrdenanteDesdeStorage() {
    const storedData = localStorage.getItem('datosCliente');

    if (storedData) {
      const datos = JSON.parse(storedData);

      const cuentaOrdenante = datos.clabe || "646180606500000000";
      let tipoCuentaOrdenante = "Desconocido";
      const primerosTres = cuentaOrdenante.substring(0, 3);
      const institucionEncontrada = this.institucionesList.find(
        (institucion) => institucion.inicioClabe === primerosTres
      );

      switch (cuentaOrdenante.length) {
        case 16:
          tipoCuentaOrdenante = "3";
          break;
        case 10:
          tipoCuentaOrdenante = "10";
          break;
        case 18:
          tipoCuentaOrdenante = "40";
          break;
      }

      this.ordenate = {
        cuentaOrdenante: cuentaOrdenante,
        nombreOrdenante: (datos.nombre_prospecto || "CAJA_RDAM").substring(0, 40),
        rfcCurpOrdenante: datos.rfcCurpOrdenante || "ND",
        tipoCuentaOrdenante: tipoCuentaOrdenante,
        institucionOperante: institucionEncontrada,
        cveCliente: datos.clave_cliente.replace(/^TIJ-0+|-[A-Z]+$/g, '')
      };
    }
  }

  limpiarYVerificarCuenta() {
    let cuenta = this.formTraspaso.value.cuentaBeneficiario || "";
    cuenta = cuenta.replace(/\s+/g, "").substring(0, 18);
    this.formTraspaso.patchValue({ cuentaBeneficiario: cuenta });
    this.searchCLAVE(cuenta);
  }

  getFechaOperacion(): string {
    let nowMX = new Date(new Date().toLocaleString(environment.locale, { timeZone: environment.timeZone }));
    this.fechaOperacion = nowMX.toISOString().split("T")[0];
    return this.fechaOperacion;
  }

  validarMonto() {
    let monto = this.formOrden.get('monto')?.value;

    if (monto && monto.startsWith('.')) {
      this.formOrden.patchValue({ monto: '0' + monto });
    }
  }

  async crudMovimientoTraspasoMismaCuentas() {
    const tipoTraspaso = this.formOrden.get('tipos_traspaso')?.value;
    let claveTraspaso = "0002";

    const montoFormulario = parseFloat(this.formOrden.get('monto')?.value || "0");
    const saldoDisponibleVista = parseFloat(this.datosSaldo?.info?.saldo || "0");
    const saldoDisponibleMenor = parseFloat(this.datosSaldoParteSocial?.info?.saldo || "0");

    if (tipoTraspaso === '0002') {
      if (montoFormulario > saldoDisponibleMenor) {
        this.presentAlert("Saldo a la vista insuficiente para esta operación.");
        return;
      }
      claveTraspaso = "0003";
    }

    if (montoFormulario > saldoDisponibleVista) {
      this.presentAlert("Saldo a la vista insuficiente para esta operación.");
      return;
    }

    const autorizado = await this.solicitarYValidarCodigoTraspaso();
    if (!autorizado) {
      return;
    }

    const loading = await this.presentLoading("Procesando traspaso...");
    const data = {
      tokenAutorizacion: this.tokenAutorizacionSeguridad,
      tipoCuentaOrigen: claveTraspaso,
      tipoCuentaDestino: tipoTraspaso,
      monto: montoFormulario
    };

    this.spei.crudMovimientoTraspaso(data).subscribe({
      next: async (response) => {
        await loading.dismiss();
        if (response && response.codigo === 0) {
          this.presentAlert('Traspaso registrado con éxito');
          this.searchSaldoCliente();
          this.searchSaldoClienteSocial();
          this.formOrden.reset();
        } else {
          this.presentAlert(response?.error || response?.mensaje || 'Error al realizar el traspaso');
          this.searchSaldoCliente();
          this.searchSaldoClienteSocial();
        }
      },
      error: async (err) => {
        await loading.dismiss();
        this.presentAlert(err?.error?.mensaje || err?.error?.error || 'Error al registrar el Traspaso');
      }
    });
  }


  async presentAlert(message: string) {
    const alert = await this.alertCtrl.create({
      header: "Alerta",
      message: message,
      buttons: ["Aceptar"],
      cssClass: "custom-alert",
    });

    await alert.present();
  }

  async presentLoading(mensaje: string) {
    const loading = await this.loadingCtrl.create({
      message: mensaje,
      spinner: "crescent",
    });
    await loading.present();
    return loading;
  }

  onSegmentChanged(event: any) { }

  async crudMovimientoTraspasoTerceros() {
    const tipoTraspaso = this.formTraspaso.get('tipos_traspaso')?.value;
    const montoFormulario = parseFloat(this.formTraspaso.get('monto')?.value || "0");
    const saldoDisponibleVista = parseFloat(this.datosSaldo?.info?.saldo || "0");

    if (!this.clientes) {
      this.presentAlert("Ingresa una cuenta o clave válida del socio destino.");
      return;
    }

    if (montoFormulario > saldoDisponibleVista) {
      this.presentAlert("Saldo a la vista insuficiente para esta operación.");
      return;
    }

    if (this.ordenate.cveCliente === this.clientes) {
      this.presentAlert("No se puede realizar al mismo cliente de la cuenta");
      return;
    }

    const autorizado = await this.solicitarYValidarCodigoTraspaso();
    if (!autorizado) {
      return;
    }

    const loading = await this.presentLoading("Procesando traspaso...");
    const data = {
      tokenAutorizacion: this.tokenAutorizacionSeguridad,
      tipoCuentaOrigen: "0002",
      tipoCuentaDestino: tipoTraspaso,
      cveClienteDestino: this.clientes,
      monto: montoFormulario
    };

    this.spei.crudMovimientoTraspaso(data).subscribe({
      next: async (response) => {
        await loading.dismiss();
        if (response && response.codigo === 0) {
          this.presentAlert('Traspaso registrado con éxito');
          this.searchSaldoCliente();
          this.searchSaldoClienteSocial();
          this.formTraspaso.reset();
        } else {
          this.presentAlert(response?.error || response?.mensaje || 'Error al realizar el traspaso');
          this.searchSaldoCliente();
          this.searchSaldoClienteSocial();
        }
      },
      error: async (err) => {
        await loading.dismiss();
        this.presentAlert(err?.error?.mensaje || err?.error?.error || 'Error al registrar el Traspaso');
      }
    });
  }

  private solicitarYValidarCodigoTraspaso(): Promise<boolean> {
    return new Promise((resolve) => {
      this.incorrectMessage = '';
      this.tokenSolicitudSeguridad = '';
      this.tokenAutorizacionSeguridad = '';

      this.codigoSeguridadService.solicitarCodigo('TRASPASO').subscribe({
        next: (response) => {
          if (response.codigo === 0) {
            this.tokenSolicitudSeguridad = response.tokenSolicitud || '';
            this.timeLeft = response.expiracionSegundos ? Math.floor(response.expiracionSegundos) : 120;
            this.iniciarTemporizadorOtp();
            const destino = response.destinatarioEnmascarado || 'tu correo registrado';
            this.abrirModalOtpTraspaso(destino, resolve);
          } else {
            this.presentAlert(response.mensaje || 'Error al solicitar código de seguridad.');
            resolve(false);
          }
        },
        error: (err) => {
          this.presentAlert(err?.error?.mensaje || 'Error al enviar el código de seguridad.');
          resolve(false);
        }
      });
    });
  }

  private iniciarTemporizadorOtp() {
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.timeLeft--;
      if (this.timeLeft <= 0) {
        clearInterval(this.timer);
      }
      this.actualizarMensajeOtp();
    }, 1000);
  }

  private async abrirModalOtpTraspaso(destino: string, resolve: (value: boolean) => void) {
    this.alertInstance = await this.alertCtrl.create({
      header: 'Autorización de Traspaso',
      subHeader: `Código enviado a: ${destino}`,
      backdropDismiss: false,
      cssClass: 'otp-custom-alert',
      message: `Tiempo restante: ${this.timeLeft} segundos`,
      inputs: [
        {
          name: 'otpCode',
          type: 'number',
          placeholder: 'Código de 6 dígitos'
        }
      ],
      buttons: [
        {
          text: 'Cancelar',
          role: 'cancel',
          handler: () => {
            clearInterval(this.timer);
            resolve(false);
          }
        },
        {
          text: 'Verificar',
          handler: async (data) => {
            const valido = await this.verificarCodigoTraspaso(data.otpCode);
            if (valido) {
              resolve(true);
            }
            return valido;
          }
        }
      ]
    });

    await this.alertInstance.present();
    this.actualizarMensajeOtp();
  }

  private actualizarMensajeOtp() {
    if (this.alertInstance) {
      this.alertInstance.message = `Tiempo restante: ${this.timeLeft} segundos`
        + (this.incorrectMessage ? `${this.incorrectMessage}` : '');
    }
  }

  private verificarCodigoTraspaso(code: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (code === null || code === undefined || `${code}`.trim() === '') {
        this.incorrectMessage = ' : Ingresa un código de verificación válido.';
        this.actualizarMensajeOtp();
        resolve(false);
        return;
      }

      this.codigoSeguridadService.validarCodigo(`${code}`.trim(), 'TRASPASO', this.tokenSolicitudSeguridad).subscribe({
        next: (res) => {
          if (res.valido) {
            this.tokenAutorizacionSeguridad = res.tokenAutorizacion || '';
            clearInterval(this.timer);
            resolve(true);
          } else {
            this.incorrectMessage = ` : ${res.mensaje}`;
            if (res.codigo === 2) {
              clearInterval(this.timer);
              if (this.alertInstance) {
                this.alertInstance.dismiss();
              }
              this.presentAlert(res.mensaje);
              resolve(false);
              return;
            }
            this.actualizarMensajeOtp();
            resolve(false);
          }
        },
        error: (err) => {
          const msg = err?.error?.mensaje || 'Error al validar el código. Inténtalo nuevamente.';
          this.incorrectMessage = ` : ${msg}`;
          this.actualizarMensajeOtp();
          resolve(false);
        }
      });
    });
  }

}
