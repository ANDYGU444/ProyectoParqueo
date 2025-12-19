// Clase principal del sistema de parqueo (versión corregida)
class SistemaParqueo {
    constructor() {
        this.db = null;
        this.usuarioActual = null;
        this.espacios = [];
        this.espacioSeleccionado = null;
        this.init();
    }

    // Inicializar el sistema
    async init() {
        console.log('Inicializando sistema de parqueo...');
        
        // Verificar autenticación primero
        if (!this.verificarAutenticacion()) {
            console.log('Usuario no autenticado, mostrando modal...');
            this.mostrarModalAutenticacion();
            return;
        }

        try {
            console.log('Usuario autenticado:', this.usuarioActual);
            await this.inicializarDB();
            console.log('Base de datos inicializada');
            await this.cargarEspacios();
            console.log('Espacios cargados:', this.espacios.length);
            this.configurarEventos();
            console.log('Eventos configurados');
            this.actualizarUI();
            console.log('UI actualizada');
        } catch (error) {
            console.error('Error durante la inicialización:', error);
            this.mostrarError('Error al inicializar el sistema: ' + error.message);
        }
    }

    // Verificar si el usuario está autenticado
    verificarAutenticacion() {
        const autenticado = sessionStorage.getItem('autenticado');
        const usuario = sessionStorage.getItem('usuarioActual');

        if (autenticado === 'true' && usuario) {
            this.usuarioActual = usuario;
            return true;
        }
        return false;
    }

    // Mostrar modal de autenticación requerida
    mostrarModalAutenticacion() {
        const modal = document.getElementById('modal-autenticacion');
        if (!modal) return;
        modal.style.display = 'block';

        document.getElementById('btn-ir-login').addEventListener('click', () => {
            // El archivo de login en tu proyecto es index.html (según lo que enviaste)
            window.location.href = 'index.html';
        });
    }

    // Inicializar IndexedDB
    inicializarDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('SistemaParqueo', 1);

            request.onerror = (e) => reject(request.error || e);
            request.onsuccess = () => {
                this.db = request.result;
                resolve();
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                if (!db.objectStoreNames.contains('espacios')) {
                    const espaciosStore = db.createObjectStore('espacios', { keyPath: 'id' });
                    espaciosStore.createIndex('estado', 'estado', { unique: false });
                }

                if (!db.objectStoreNames.contains('registros')) {
                    const registrosStore = db.createObjectStore('registros', {
                        keyPath: 'id',
                        autoIncrement: true
                    });
                    registrosStore.createIndex('placa', 'placa', { unique: false });
                    registrosStore.createIndex('fechaEntrada', 'fechaEntrada', { unique: false });
                }
            };
        });
    }

    // Cargar espacios desde la base de datos
    async cargarEspacios() {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                const error = new Error('Base de datos no inicializada');
                console.error(error);
                reject(error);
                return;
            }

            const transaction = this.db.transaction(['espacios'], 'readonly');
            const store = transaction.objectStore('espacios');
            const request = store.getAll();

            request.onerror = () => {
                console.error('Error cargando espacios:', request.error);
                reject(request.error);
            };
            
            request.onsuccess = () => {
                console.log('Espacios obtenidos de BD:', request.result);
                if (request.result && request.result.length > 0) {
                    this.espacios = request.result;
                    console.log('Espacios cargados desde BD:', this.espacios.length);
                } else {
                    console.log('No hay espacios en BD, creando espacios iniciales...');
                    this.crearEspaciosIniciales();
                }
                resolve();
            };
        });
    }

    // Crear espacios iniciales si no existen
    crearEspaciosIniciales() {
        // Usamos los códigos de sector (i, c, d, f)
        const sectores = ['i', 'c', 'd', 'f'];
        this.espacios = [];

        sectores.forEach(sector => {
            for (let i = 1; i <= 10; i++) {
                const id = `${sector}-${i.toString().padStart(2, '0')}`; // e.g. i-01
                this.espacios.push({
                    id: id,
                    estado: 'disponible',
                    placa: '',
                    fechaEntrada: null,
                    horaEntrada: null,
                    clienteMensual: false,
                    usuarioRegistro: null
                });
            }
        });
    }

    // Guardar espacios en la base de datos (actualiza/crea individualmente, no borra todo)
    guardarEspacios() {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Base de datos no inicializada'));
                return;
            }

            const transaction = this.db.transaction(['espacios'], 'readwrite');
            const store = transaction.objectStore('espacios');
            
            // Limpiar errores anteriores
            store.onerror = null;
            
            // Primero limpiar todos los registros existentes
            const clearRequest = store.clear();
            
            clearRequest.onsuccess = () => {
                console.log('Espacios anteriores limpiados, guardando nuevos...');
                
                // Agregar cada espacio individualmente
                let completed = 0;
                let hasError = false;
                
                if (this.espacios.length === 0) {
                    resolve();
                    return;
                }
                
                this.espacios.forEach(espacio => {
                    const request = store.add(espacio);
                    
                    request.onsuccess = () => {
                        completed++;
                        if (completed === this.espacios.length && !hasError) {
                            console.log('Todos los espacios guardados exitosamente');
                            resolve();
                        }
                    };
                    
                    request.onerror = () => {
                        console.error('Error guardando espacio:', espacio.id, request.error);
                        hasError = true;
                        reject(request.error);
                    };
                });
            };
            
            clearRequest.onerror = () => {
                console.error('Error limpiando espacios:', clearRequest.error);
                reject(clearRequest.error);
            };
        });
    }

    // Guardar registro de parqueo
    guardarRegistroParqueo(espacio, accion, tarifa = 0) {
        if (!this.db) {
            console.warn('DB no inicializada: registro no guardado');
            return;
        }

        const transaction = this.db.transaction(['registros'], 'readwrite');
        const store = transaction.objectStore('registros');

        const registro = {
            espacioId: espacio.id,
            placa: espacio.placa,
            accion: accion,
            fechaEntrada: espacio.fechaEntrada,
            fechaSalida: accion === 'salida' ? new Date() : null,
            usuario: this.usuarioActual,
            fechaRegistro: new Date(),
            clienteMensual: espacio.clienteMensual,
            tarifa: tarifa
        };

        store.add(registro);
    }

    // Configurar eventos de la interfaz
    configurarEventos() {
        // Evento para cerrar sesión
        const btnCerrar = document.getElementById('btn-cerrar-sesion');
        if (btnCerrar) {
            btnCerrar.addEventListener('click', () => {
                this.cerrarSesion();
            });
        }

        // Eventos para cerrar modales (buscar el modal más cercano)
        document.querySelectorAll('.cerrar').forEach(cerrar => {
            cerrar.addEventListener('click', (e) => {
                const modal = e.target.closest('.modal');
                if (modal) {
                    modal.style.display = 'none';
                }
                this.resetearFormularioRegistro();
            });
        });

        // Botón cancelar registro
        const btnCancelar = document.getElementById('btn-cancelar-registro');
        if (btnCancelar) {
            btnCancelar.addEventListener('click', () => {
                const modal = document.getElementById('modal-registro');
                if (modal) modal.style.display = 'none';
                this.resetearFormularioRegistro();
            });
        }

        // Cerrar factura (botón está dentro de modal, pero puede ser reemplazado dinámicamente)
        document.getElementById('btn-cerrar-factura')?.addEventListener('click', () => {
            document.getElementById('modal-facturacion').style.display = 'none';
        });

        // Evento para formulario de registro
        const formRegistro = document.getElementById('form-registro');
        if (formRegistro) {
            formRegistro.addEventListener('submit', (e) => {
                e.preventDefault();
                this.registrarVehiculo();
            });
        }

        // Validación en tiempo real del campo placa
        const placaInput = document.getElementById('placa');
        if (placaInput) {
            placaInput.addEventListener('input', (e) => {
                this.validarPlacaEnTiempoReal(e.target);
            });
        }

        // Cerrar modal al hacer clic fuera
        window.addEventListener('click', (e) => {
            const modalRegistro = document.getElementById('modal-registro');
            const modalFacturacion = document.getElementById('modal-facturacion');
            const modalAutenticacion = document.getElementById('modal-autenticacion');

            if (e.target === modalRegistro) {
                modalRegistro.style.display = 'none';
                this.resetearFormularioRegistro();
            }
            if (e.target === modalFacturacion) {
                modalFacturacion.style.display = 'none';
            }
            if (e.target === modalAutenticacion) {
                modalAutenticacion.style.display = 'none';
            }
        });
    }

    // Resetear formulario de registro
    resetearFormularioRegistro() {
        const btnGuardar = document.querySelector('#form-registro button[type="submit"]');
        if (btnGuardar) {
            btnGuardar.classList.remove('procesando', 'exitoso');
            btnGuardar.disabled = false;
            btnGuardar.textContent = 'Registrar';
        }

        const placaInput = document.getElementById('placa');
        if (placaInput) {
            // Intentar obtener variable CSS --danger o usar fallback
            const root = getComputedStyle(document.documentElement);
            const borderDefault = root.getPropertyValue('--border') || '';
            placaInput.style.borderColor = borderDefault || '';
        }
    }

    // Validar placa en tiempo real
    validarPlacaEnTiempoReal(input) {
        const valor = input.value.toUpperCase();
        const btnGuardar = document.querySelector('#form-registro button[type="submit"]');

        // Validar formato básico de placa
        const formatoValido = /^[A-Z0-9-]{4,10}$/.test(valor);

        if (valor.length > 0 && !formatoValido) {
            // usar variable CSS si existe, si no usar rojo
            const root = getComputedStyle(document.documentElement);
            const danger = root.getPropertyValue('--danger') || '#f44336';
            input.style.borderColor = danger;
            if (btnGuardar) btnGuardar.disabled = true;
        } else if (valor.length > 0 && formatoValido) {
            const root = getComputedStyle(document.documentElement);
            const secondary = root.getPropertyValue('--secondary') || '#4caf50';
            input.style.borderColor = secondary;
            if (btnGuardar) btnGuardar.disabled = false;
        } else {
            input.style.borderColor = '';
            if (btnGuardar) btnGuardar.disabled = false;
        }

        input.value = valor; // Forzar mayúsculas
    }

    // Cerrar sesión
    cerrarSesion() {
        if (confirm('¿Está seguro de que desea cerrar sesión?')) {
            sessionStorage.removeItem('autenticado');
            sessionStorage.removeItem('usuarioActual');
            window.location.href = 'index.html';
        }
    }

    // Actualizar la interfaz de usuario
    actualizarUI() {
        this.renderizarEspacios();
        this.actualizarContadores();

        // Mostrar información del usuario actual
        if (this.usuarioActual) {
            const el = document.getElementById('usuario-actual');
            if (el) el.textContent = this.usuarioActual;
        }
    }

    // Renderizar espacios en la interfaz
    renderizarEspacios() {
        // Mapear nombres de contenedor a prefijo usado en id
        const sectorMap = {
            izquierda: 'i',
            centro: 'c',
            derecha: 'd',
            fondo: 'f'
        };

        Object.keys(sectorMap).forEach(sector => {
            const contenedor = document.getElementById(`sector-${sector}`);
            if (!contenedor) return;
            contenedor.innerHTML = '';

            const prefijo = sectorMap[sector];
            const espaciosSector = this.espacios.filter(espacio => espacio.id.startsWith(prefijo + '-'));

            espaciosSector.forEach(espacio => {
                const elementoEspacio = document.createElement('div');
                elementoEspacio.className = `espacio ${espacio.estado}`;
                elementoEspacio.dataset.id = espacio.id;

                elementoEspacio.innerHTML = `
                    <div class="numero">${espacio.id}</div>
                    ${espacio.estado === 'ocupado' ? `<div class="placa">${espacio.placa}</div>` : ''}
                `;

                elementoEspacio.addEventListener('click', () => {
                    // al hacer click buscamos el espacio actual por id (referencia actualizada)
                    const actual = this.espacios.find(e => e.id === espacio.id);
                    if (actual) {
                        this.manejarClickEspacio(actual);
                    } else {
                        this.mostrarError('Espacio no encontrado');
                    }
                });

                contenedor.appendChild(elementoEspacio);
            });
        });
    }

    // Actualizar contadores de disponibilidad
    actualizarContadores() {
        const disponibles = this.espacios.filter(e => e.estado === 'disponible').length;
        const ocupados = this.espacios.filter(e => e.estado === 'ocupado').length;

        const elDisp = document.getElementById('contador-disponibles');
        const elOcc = document.getElementById('contador-ocupados');
        if (elDisp) elDisp.textContent = disponibles;
        if (elOcc) elOcc.textContent = ocupados;
    }

    // Manejar clic en un espacio
    manejarClickEspacio(espacio) {
        this.espacioSeleccionado = espacio;

        if (espacio.estado === 'disponible') {
            this.mostrarModalRegistro(espacio);
        } else {
            this.mostrarModalFacturacion(espacio);
        }
    }

    // Mostrar modal para registrar vehículo
    mostrarModalRegistro(espacio) {
        const modal = document.getElementById('modal-registro');
        const placaInput = document.getElementById('placa');
        const fechaEntradaInput = document.getElementById('fecha-entrada');
        const horaEntradaInput = document.getElementById('hora-entrada');

        // Limpiar y resetear formulario
        if (placaInput) placaInput.value = '';
        const clienteMensualInput = document.getElementById('cliente-mensual');
        if (clienteMensualInput) clienteMensualInput.checked = false;
        this.resetearFormularioRegistro();

        // Establecer fecha y hora actual
        const ahora = new Date();
        if (fechaEntradaInput) fechaEntradaInput.value = this.formatearFecha(ahora);
        if (horaEntradaInput) horaEntradaInput.value = this.formatearHora(ahora);

        // Mostrar modal
        if (modal) {
            modal.style.display = 'block';
            placaInput?.focus();
        }
    }

    // Registrar vehículo 
    async registrarVehiculo() {
        console.log('Iniciando registro de vehículo...');
        
        const modal = document.getElementById('modal-registro');
        const placa = document.getElementById('placa').value.toUpperCase().trim();
        const clienteMensual = document.getElementById('cliente-mensual').checked;
        const btnGuardar = document.querySelector('#form-registro button[type="submit"]');

        console.log('Datos del formulario:', { placa, clienteMensual, espacio: this.espacioSeleccionado });

        // Validaciones...
        if (!placa) {
            this.mostrarError('Por favor ingrese la placa del vehículo');
            return;
        }

        if (!this.espacioSeleccionado) {
            this.mostrarError('No se ha seleccionado un espacio válido');
            return;
        }

        // Validar formato de placa
        const formatoPlaca = /^[A-Z0-9-]{4,10}$/;
        if (!formatoPlaca.test(placa)) {
            this.mostrarError('Formato de placa inválido. Use letras, números y guiones (4-10 caracteres)');
            return;
        }

        // Cambiar estado del botón
        btnGuardar.classList.add('procesando');
        btnGuardar.disabled = true;
        btnGuardar.textContent = 'Registrando...';

        try {
            console.log('Procesando registro...');
            
            // Simular procesamiento
            await new Promise(resolve => setTimeout(resolve, 800));

            // Verificar que el espacio aún esté disponible
            const espacioIndex = this.espacios.findIndex(e => e.id === this.espacioSeleccionado.id);
            console.log('Índice del espacio:', espacioIndex);
            
            if (espacioIndex === -1) {
                throw new Error('Espacio no encontrado en la lista');
            }
            
            if (this.espacios[espacioIndex].estado !== 'disponible') {
                throw new Error('El espacio ya no está disponible');
            }

            console.log('Actualizando espacio en índice:', espacioIndex);
            
            // Actualizar espacio
            this.espacios[espacioIndex].estado = 'ocupado';
            this.espacios[espacioIndex].placa = placa;
            this.espacios[espacioIndex].fechaEntrada = new Date();
            this.espacios[espacioIndex].horaEntrada = new Date();
            this.espacios[espacioIndex].clienteMensual = clienteMensual;
            this.espacios[espacioIndex].usuarioRegistro = this.usuarioActual;

            console.log('Espacio actualizado:', this.espacios[espacioIndex]);

            // Guardar en base de datos
            console.log('Guardando espacios en BD...');
            await this.guardarEspacios();
            console.log('Espacios guardados exitosamente');
            
            this.guardarRegistroParqueo(this.espacios[espacioIndex], 'entrada');
            console.log('Registro de parqueo guardado');

            // Éxito - cambiar estado del botón
            btnGuardar.classList.remove('procesando');
            btnGuardar.classList.add('exitoso');
            btnGuardar.textContent = '✓ Registrado';

            // Actualizar UI después de un breve delay
            setTimeout(() => {
                this.actualizarUI();
                modal.style.display = 'none';
                this.resetearFormularioRegistro();
                this.mostrarExito(`Vehículo ${placa} registrado en espacio ${this.espacios[espacioIndex].id}`);
                this.espacioSeleccionado = null;
            }, 600);

        } catch (error) {
            console.error('Error completo al registrar vehículo:', error);
            this.mostrarError(error.message || 'Error al registrar el vehículo');
            btnGuardar.classList.remove('procesando');
            btnGuardar.disabled = false;
            btnGuardar.textContent = 'Registrar';
        }
    }

    // Mostrar modal de facturación
    mostrarModalFacturacion(espacio) {
        const modal = document.getElementById('modal-facturacion');
        const contenidoFactura = document.getElementById('contenido-factura');

        if (!espacio) {
            this.mostrarError('Espacio inválido para facturar');
            return;
        }

        // Recalcular tarifa con los datos actuales del espacio
        const tarifa = this.calcularTarifa(espacio);

        // Generar contenido de la factura
        if (contenidoFactura) contenidoFactura.innerHTML = this.generarFactura(espacio, tarifa);

        // Actualizar botones (se reconstruyen)
        this.actualizarBotonesFacturacion(tarifa.total);

        // Mostrar modal
        if (modal) modal.style.display = 'block';
    }

    actualizarBotonesFacturacion(tarifaTotal) {
        const botonesContainer = document.querySelector('#modal-facturacion .botones');
        if (!botonesContainer) return;

        botonesContainer.innerHTML = `
            <button type="button" id="btn-pagar" class="primary">Pagar y Liberar (₡${tarifaTotal.toFixed(2)})</button>
            <button type="button" id="btn-imprimir" class="secondary">Imprimir</button>
            <button type="button" id="btn-cerrar-factura" class="secondary">Cancelar</button>
        `;

        // Reconfigurar eventos
        const btnPagar = document.getElementById('btn-pagar');
        const btnImprimir = document.getElementById('btn-imprimir');
        const btnCerrar = document.getElementById('btn-cerrar-factura');

        if (btnPagar) {
            btnPagar.addEventListener('click', () => {
                this.procesarPago(tarifaTotal);
            });
        }
        if (btnImprimir) {
            btnImprimir.addEventListener('click', () => {
                this.imprimirFactura();
            });
        }
        if (btnCerrar) {
            btnCerrar.addEventListener('click', () => {
                document.getElementById('modal-facturacion').style.display = 'none';
            });
        }
    }

    // Procesar pago y liberar espacio
    async procesarPago(tarifaTotal) {
        const modal = document.getElementById('modal-facturacion');
        const btnPagar = document.getElementById('btn-pagar');

        if (!this.espacioSeleccionado) {
            this.mostrarError('No se ha seleccionado un espacio válido');
            return;
        }

        if (btnPagar) {
            btnPagar.classList.add('procesando');
            btnPagar.disabled = true;
            btnPagar.textContent = 'Procesando pago...';
        }

        try {
            // Simular procesamiento de pago
            await new Promise(resolve => setTimeout(resolve, 900));

            // Guardar registro de salida CON LA TARIFA
            this.guardarRegistroParqueo(this.espacioSeleccionado, 'salida', tarifaTotal);

            // Actualizar el espacio en el array (no modificar el objeto antiguo)
            const idx = this.espacios.findIndex(e => e.id === this.espacioSeleccionado.id);
            if (idx === -1) throw new Error('No se encontró el espacio para liberar');

            const espacioId = this.espacios[idx].id;

            this.espacios[idx] = {
                ...this.espacios[idx],
                estado: 'disponible',
                placa: '',
                fechaEntrada: null,
                horaEntrada: null,
                clienteMensual: false,
                usuarioRegistro: null
            };

            // Actualizar referencia
            this.espacioSeleccionado = this.espacios[idx];

            // Guardar cambios
            await this.guardarEspacios();

            if (btnPagar) {
                btnPagar.classList.remove('procesando');
                btnPagar.classList.add('exitoso');
                btnPagar.textContent = '✓ Pagado';
            }

            // Actualizar UI
            setTimeout(() => {
                this.actualizarUI();
                if (modal) modal.style.display = 'none';
                this.mostrarExito(`Pago procesado exitosamente. Espacio ${espacioId} liberado. Total: ₡${tarifaTotal.toFixed(2)}`);
                this.espacioSeleccionado = null;
            }, 500);

        } catch (error) {
            console.error('Error al procesar pago:', error);
            this.mostrarError('Error al procesar el pago');
            if (btnPagar) {
                btnPagar.classList.remove('procesando');
                btnPagar.disabled = false;
                btnPagar.textContent = `Pagar y Liberar (₡${tarifaTotal.toFixed(2)})`;
            }
        }
    }

    // Calcular tarifa según las reglas de negocio
    calcularTarifa(espacio) {
        const entrada = espacio.fechaEntrada ? new Date(espacio.fechaEntrada) : new Date();
        const salida = new Date();

        // Calcular duración en horas
        const duracionMs = salida - entrada;
        const duracionHoras = duracionMs / (1000 * 60 * 60);

        let tarifaTotal = 0;

        if (espacio.clienteMensual) {
            tarifaTotal = 20000; // Tarifa mensual fija (ajustable)
        } else {
            if (duracionHoras <= 1) {
                tarifaTotal = 1000;
            } else if (duracionHoras > 1 && duracionHoras <= 3) {
                const horasCompletas = Math.ceil(duracionHoras);
                tarifaTotal = horasCompletas * 1000;
            } else if (duracionHoras > 3 && duracionHoras < 4) {
                tarifaTotal = 2500;
            } else if (duracionHoras >= 4 && duracionHoras < 24) {
                tarifaTotal = 3500;
            } else {
                const diasCompletos = Math.floor(duracionHoras / 24);
                const horasRestantes = duracionHoras % 24;
                tarifaTotal = diasCompletos * 3500;

                if (horasRestantes > 0) {
                    if (horasRestantes <= 1) {
                        tarifaTotal += 1000;
                    } else if (horasRestantes > 1 && horasRestantes <= 3) {
                        tarifaTotal += Math.ceil(horasRestantes) * 1000;
                    } else if (horasRestantes > 3 && horasRestantes < 4) {
                        tarifaTotal += 2500;
                    } else {
                        tarifaTotal += 3500;
                    }
                }
            }
        }

        // Calcular desglose fiscal (IVA 13% incluido)
        const subtotal = Number((tarifaTotal / 1.13).toFixed(2));
        const iva = Number((tarifaTotal - subtotal).toFixed(2));

        return {
            total: tarifaTotal,
            subtotal: subtotal,
            iva: iva,
            duracion: duracionHoras,
            entrada: entrada,
            salida: salida
        };
    }

    generarFactura(espacio, tarifa) {
        return `
            <div class="factura-header">
                <h4>Parqueo TukiCompany</h4>
                <p>ID: 123-456789-001</p>
                <p><small>Atendido por: ${this.usuarioActual || 'N/A'}</small></p>
            </div>
            <div class="factura-detalles">
                <p><strong>Placa:</strong> ${espacio.placa}</p>
                <p><strong>Espacio:</strong> ${espacio.id}</p>
                <p><strong>Fecha:</strong> ${this.formatearFecha(tarifa.entrada)}</p>
                <p><strong>Entrada:</strong> ${this.formatearHora(tarifa.entrada)}</p>
                <p><strong>Salida:</strong> ${this.formatearHora(tarifa.salida)}</p>
                <p><strong>Duración:</strong> ${tarifa.duracion.toFixed(2)} horas</p>
                <p><strong>Tipo:</strong> ${espacio.clienteMensual ? "Cliente Mensual" : 'Cliente Ocasional'}</p>
                <hr>
                <p><strong>Subtotal:</strong> ₡${tarifa.subtotal.toFixed(2)}</p>
                <p><strong>IVA (13%):</strong> ₡${tarifa.iva.toFixed(2)}</p>
                <p><strong>Total a pagar:</strong> ₡${tarifa.total.toFixed(2)}</p>
            </div>
            <div class="factura-footer">
                <p>¡Gracias por preferirnos!</p>
            </div>
        `;
    }

    // Imprimir factura
    imprimirFactura() {
        const contenidoOriginal = document.getElementById('contenido-factura')?.innerHTML || '';

        const ventanaImpresion = window.open('', '_blank');
        ventanaImpresion.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Factura de Estacionamiento</title>
                <style>
                    body {
                        font-family: Arial, sans-serif;
                        margin: 20px;
                        max-width: 400px;
                    }
                    .factura-header {
                        text-align: center;
                        margin-bottom: 20px;
                    }
                    .factura-header h4 {
                        color: #333;
                        margin-bottom: 5px;
                    }
                    .factura-detalles p {
                        margin-bottom: 8px;
                        display: flex;
                        justify-content: space-between;
                    }
                    .factura-detalles hr {
                        margin: 15px 0;
                    }
                    .factura-footer {
                        text-align: center;
                        margin-top: 20px;
                        font-style: italic;
                    }
                    @media print {
                        body { margin: 10px; }
                    }
                </style>
            </head>
            <body>
                ${contenidoOriginal}
            </body>
            </html>
        `);

        ventanaImpresion.document.close();

        setTimeout(() => {
            ventanaImpresion.print();
        }, 500);
    }

    // Mostrar mensaje de error
    mostrarError(mensaje) {
        alert(`❌ ${mensaje}`);
    }

    // Mostrar mensaje de éxito
    mostrarExito(mensaje) {
        alert(`✅ ${mensaje}`);
    }

    // Formatear fecha como dd/MM/aaaa
    formatearFecha(fecha) {
        const d = new Date(fecha);
        const dia = d.getDate().toString().padStart(2, '0');
        const mes = (d.getMonth() + 1).toString().padStart(2, '0');
        const año = d.getFullYear();
        return `${dia}/${mes}/${año}`;
    }

    // Formatear hora como hh:mm:ss tt (12 horas con AM/PM)
    formatearHora(fecha) {
        const d = new Date(fecha);
        let horas = d.getHours();
        const minutos = d.getMinutes().toString().padStart(2, '0');
        const segundos = d.getSeconds().toString().padStart(2, '0');
        const ampm = horas >= 12 ? 'PM' : 'AM';

        horas = horas % 12;
        horas = horas ? horas : 12; // La hora '0' debe ser '12'

        return `${horas.toString().padStart(2, '0')}:${minutos}:${segundos} ${ampm}`;
    }
}

// Inicializar el sistema cuando se carga la página
document.addEventListener('DOMContentLoaded', () => {
    window.sistemaParqueo = new SistemaParqueo();
});
