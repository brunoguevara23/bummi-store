
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import './App.css'

const WHATSAPP = '51932558864'
const BUCKET = 'product-images'

function App() {
  const [session, setSession] = useState(null)
  const [esAdmin, setEsAdmin] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [productos, setProductos] = useState([])
  const [carrito, setCarrito] = useState([])
  const [vista, setVista] = useState('tienda')
  const [correo, setCorreo] = useState('')
  const [password, setPassword] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [archivoImagen, setArchivoImagen] = useState(null)
  const [vistaPrevia, setVistaPrevia] = useState('')

  const [form, setForm] = useState({
    id: null,
    name: '',
    description: '',
    category: '',
    price: '',
    stock: '',
    image_url: '',
    active: true
  })

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setCargando(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nuevaSession) => {
        setSession(nuevaSession)
      }
    )

    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) {
      setEsAdmin(false)
      setCargando(false)
      cargarProductos()
      return
    }

    verificarAdmin()
  }, [session])

  async function verificarAdmin() {
    setCargando(true)

    const { data, error } = await supabase
      .from('admins')
      .select('user_id')
      .eq('user_id', session.user.id)
      .maybeSingle()

    if (error) {
      setMensaje('No se pudo verificar el administrador: ' + error.message)
      setEsAdmin(false)
    } else {
      setEsAdmin(!!data)
    }

    await cargarProductos()
    setCargando(false)
  }

  async function cargarProductos() {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      setMensaje('Error al cargar productos: ' + error.message)
      return
    }

    setProductos(data || [])
  }

  async function iniciarSesion(e) {
    e.preventDefault()
    setMensaje('')

    const { error } = await supabase.auth.signInWithPassword({
      email: correo,
      password
    })

    if (error) {
      setMensaje('No se pudo iniciar sesión: ' + error.message)
    } else {
      setPassword('')
      setVista('admin')
    }
  }

  async function cerrarSesion() {
    await supabase.auth.signOut()
    setVista('tienda')
    setMensaje('')
  }

  function nuevoProducto() {
    setForm({
      id: null,
      name: '',
      description: '',
      category: '',
      price: '',
      stock: '',
      image_url: '',
      active: true
    })

    setArchivoImagen(null)
    setVistaPrevia('')
    setMensaje('')
  }

  function editarProducto(producto) {
    setForm({
      id: producto.id,
      name: producto.name || '',
      description: producto.description || '',
      category: producto.category || '',
      price: producto.price ?? '',
      stock: producto.stock ?? '',
      image_url: producto.image_url || '',
      active: producto.active
    })

    setArchivoImagen(null)
    setVistaPrevia(producto.image_url || '')
    setMensaje('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function seleccionarImagen(e) {
    const archivo = e.target.files?.[0]

    if (!archivo) return

    if (!archivo.type.startsWith('image/')) {
      setMensaje('Selecciona un archivo de imagen válido.')
      e.target.value = ''
      return
    }

    if (archivo.size > 5 * 1024 * 1024) {
      setMensaje('La imagen no debe superar los 5 MB.')
      e.target.value = ''
      return
    }

    setArchivoImagen(archivo)
    setVistaPrevia(URL.createObjectURL(archivo))
    setMensaje('')
  }

  async function subirImagen() {
    if (!archivoImagen) return form.image_url.trim() || null

    const extension = archivoImagen.name.split('.').pop()?.toLowerCase() || 'jpg'
    const nombreArchivo = `${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`
    const ruta = `productos/${nombreArchivo}`

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(ruta, archivoImagen, {
        cacheControl: '3600',
        upsert: false,
        contentType: archivoImagen.type
      })

    if (error) {
      throw new Error('Error al subir la fotografía: ' + error.message)
    }

    const { data } = supabase.storage
      .from(BUCKET)
      .getPublicUrl(ruta)

    return data.publicUrl
  }

  async function guardarProducto(e) {
    e.preventDefault()
    setGuardando(true)
    setMensaje('')

    const precio = Number(form.price)
    const stock = Number(form.stock)

    if (
      !form.name.trim() ||
      !form.category.trim() ||
      form.price === '' ||
      form.stock === '' ||
      !Number.isFinite(precio) ||
      !Number.isInteger(stock) ||
      precio < 0 ||
      stock < 0
    ) {
      setMensaje('Completa los campos correctamente. El precio y stock no pueden ser negativos.')
      setGuardando(false)
      return
    }

    try {
      setMensaje('Subiendo fotografía y guardando producto... 💗')

      const imageUrl = await subirImagen()

      const producto = {
        name: form.name.trim(),
        description: form.description.trim(),
        category: form.category.trim(),
        price: precio,
        stock,
        image_url: imageUrl,
        active: form.active
      }

      let resultado

      if (form.id) {
        resultado = await supabase
          .from('products')
          .update(producto)
          .eq('id', form.id)
      } else {
        resultado = await supabase
          .from('products')
          .insert(producto)
      }

      if (resultado.error) {
        throw new Error(resultado.error.message)
      }

      setMensaje('¡Producto y fotografía guardados correctamente! 💗')
      nuevoProducto()
      await cargarProductos()
    } catch (error) {
      setMensaje(error.message)
    }

    setGuardando(false)
  }

  async function eliminarProducto(id) {
    if (!window.confirm('¿Seguro que deseas eliminar este producto?')) return

    const { error } = await supabase
      .from('products')
      .delete()
      .eq('id', id)

    if (error) {
      setMensaje('No se pudo eliminar: ' + error.message)
    } else {
      setMensaje('Producto eliminado correctamente.')
      await cargarProductos()
    }
  }

  async function cambiarDisponibilidad(producto) {
    const { error } = await supabase
      .from('products')
      .update({ active: !producto.active })
      .eq('id', producto.id)

    if (error) setMensaje('Error: ' + error.message)
    else await cargarProductos()
  }

  function agregarCarrito(producto) {
    if (producto.stock <= 0) {
      setMensaje('Este producto no tiene stock disponible.')
      return
    }

    setCarrito(actual => {
      const existe = actual.find(item => item.id === producto.id)

      if (existe) {
        if (existe.cantidad >= producto.stock) {
          setMensaje('No hay más unidades disponibles.')
          return actual
        }

        return actual.map(item =>
          item.id === producto.id
            ? { ...item, cantidad: item.cantidad + 1 }
            : item
        )
      }

      return [...actual, { ...producto, cantidad: 1 }]
    })

    setMensaje('')
  }

  function cambiarCantidad(id, cambio) {
    setCarrito(actual =>
      actual
        .map(item => {
          if (item.id !== id) return item

          const cantidad = item.cantidad + cambio
          if (cantidad > item.stock) return item

          return { ...item, cantidad }
        })
        .filter(item => item.cantidad > 0)
    )
  }

  const total = carrito.reduce(
    (suma, item) => suma + Number(item.price) * item.cantidad,
    0
  )

  function hacerPedido() {
    if (!carrito.length) return

    const detalle = carrito.map(item =>
      `${item.name} x${item.cantidad} - S/ ${(Number(item.price) * item.cantidad).toFixed(2)}`
    ).join('\n')

    const texto = `¡Hola BUMMI! 💗 Quiero realizar este pedido:\n\n${detalle}\n\nTotal: S/ ${total.toFixed(2)}`

    window.open(
      `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(texto)}`,
      '_blank'
    )
  }

  const productosVisibles = productos.filter(p => p.active && p.stock > 0)

  if (cargando) {
    return <div className="loading">Cargando BUMMI... 💗</div>
  }

  return (
    <main>
      <header className="topbar">
        <a href="#" className="brand" onClick={() => setVista('tienda')}>
          BUMMI <span>BEAUTY STORE</span>
        </a>

        <nav>
          <button onClick={() => setVista('tienda')}>Tienda</button>
          <a href="#carrito">
            🛍️ Carrito ({carrito.reduce((n, p) => n + p.cantidad, 0)})
          </a>

          {esAdmin && (
            <button onClick={() => setVista('admin')}>Administrar</button>
          )}

          {!session ? (
            <button onClick={() => setVista('login')}>Acceso admin</button>
          ) : (
            <button onClick={cerrarSesion}>Salir</button>
          )}
        </nav>
      </header>

      {vista === 'login' && (
        <section className="login-section">
          <p className="eyebrow">ACCESO PRIVADO</p>
          <h1>Administración BUMMI</h1>
          <p>Ingresa con tu cuenta de administrador.</p>

          <form onSubmit={iniciarSesion} className="admin-form">
            <label>Correo electrónico</label>
            <input
              type="email"
              value={correo}
              onChange={e => setCorreo(e.target.value)}
              required
              placeholder="Tu correo"
            />

            <label>Contraseña</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              placeholder="Tu contraseña"
            />

            <button className="checkout" type="submit">Ingresar</button>
          </form>

          {mensaje && <p className="notice">{mensaje}</p>}
        </section>
      )}

      {vista === 'tienda' && (
        <>
          <section className="hero">
            <p className="eyebrow">TU TIENDA DE BELLEZA FAVORITA</p>
            <h1>Tu belleza,<br /><span>tu esencia.</span></h1>
            <p>Descubre esos pequeños detalles que te hacen brillar.</p>
            <a href="#productos" className="hero-button">Descubrir productos ♡</a>
            <div className="hero-decoration">🌸 ✨ 💗</div>
          </section>

          <section className="catalog" id="productos">
            <p className="eyebrow">HECHO PARA TI</p>
            <h2>Nuestros productos</h2>
            <p className="subtitle">Encuentra tus favoritos y consiéntete.</p>

            <div className="products">
              {productosVisibles.map(producto => (
                <article className="product-card" key={producto.id}>
                  {producto.image_url ? (
                    <img
                      className="product-image"
                      src={producto.image_url}
                      alt={producto.name}
                    />
                  ) : (
                    <div className="product-image">🌸</div>
                  )}

                  <div className="product-info">
                    <small>{producto.category}</small>
                    <h3>{producto.name}</h3>
                    <p>{producto.description}</p>
                    <strong>S/ {Number(producto.price).toFixed(2)}</strong>
                    <p className="stock-label">Disponibles: {producto.stock}</p>
                    <button onClick={() => agregarCarrito(producto)}>
                      Agregar al carrito +
                    </button>
                  </div>
                </article>
              ))}

              {!productosVisibles.length && (
                <p className="empty-products">
                  Pronto tendremos productos disponibles. 💗
                </p>
              )}
            </div>
          </section>

          <section className="cart-section" id="carrito">
            <h2>Tu carrito 🛍️</h2>

            {!carrito.length && <p>Tu carrito está vacío.</p>}

            {carrito.map(item => (
              <div className="cart-item" key={item.id}>
                <span>{item.name}</span>

                <div className="quantity">
                  <button onClick={() => cambiarCantidad(item.id, -1)}>−</button>
                  {item.cantidad}
                  <button onClick={() => cambiarCantidad(item.id, 1)}>+</button>
                </div>

                <strong>
                  S/ {(Number(item.price) * item.cantidad).toFixed(2)}
                </strong>
              </div>
            ))}

            <h3>Total: S/ {total.toFixed(2)}</h3>

            <button
              className="checkout"
              disabled={!carrito.length}
              onClick={hacerPedido}
            >
              Pedir por WhatsApp 💗
            </button>
          </section>
        </>
      )}

      {vista === 'admin' && (
        <section className="admin-section">
          {esAdmin ? (
            <>
              <p className="eyebrow">PANEL PRIVADO</p>
              <h1>Administrar BUMMI 💗</h1>
              <p>Gestiona tus productos, precios e inventario.</p>

              <form className="admin-form" onSubmit={guardarProducto}>
                <h2>{form.id ? 'Editar producto' : 'Agregar producto'}</h2>

                <label>Nombre del producto</label>
                <input
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  required
                  placeholder="Ej. Labial rosado"
                />

                <label>Descripción</label>
                <textarea
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                  placeholder="Descripción del producto"
                />

                <label>Categoría</label>
                <input
                  value={form.category}
                  onChange={e => setForm({ ...form, category: e.target.value })}
                  required
                  placeholder="Ej. Maquillaje"
                />

                <label>Precio en soles (S/)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.price}
                  onChange={e => setForm({ ...form, price: e.target.value })}
                  required
                />

                <label>Stock disponible</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.stock}
                  onChange={e => setForm({ ...form, stock: e.target.value })}
                  required
                />

                <label>Fotografía del producto</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={seleccionarImagen}
                />

                <small>
                  Selecciona una foto desde tu celular o computadora. Máximo 5 MB.
                </small>

                {vistaPrevia && (
                  <div className="image-preview">
                    <p>Vista previa:</p>
                    <img src={vistaPrevia} alt="Vista previa del producto" />
                  </div>
                )}

                <label>O pega un enlace de fotografía (opcional)</label>
                <input
                  type="url"
                  value={form.image_url}
                  onChange={e => {
                    setForm({ ...form, image_url: e.target.value })
                    if (!archivoImagen) setVistaPrevia(e.target.value)
                  }}
                  placeholder="https://..."
                />

                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={e => setForm({ ...form, active: e.target.checked })}
                  />
                  Producto visible en la tienda
                </label>

                <button className="checkout" type="submit" disabled={guardando}>
                  {guardando
                    ? 'Subiendo y guardando...'
                    : form.id
                      ? 'Guardar cambios'
                      : 'Agregar producto'}
                </button>

                {form.id && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={nuevoProducto}
                  >
                    Cancelar edición
                  </button>
                )}
              </form>

              {mensaje && <p className="notice">{mensaje}</p>}

              <h2>Productos registrados ({productos.length})</h2>

              <div className="admin-products">
                {productos.map(producto => (
                  <article className="admin-product" key={producto.id}>
                    <div>
                      <strong>{producto.name}</strong>
                      <p>
                        S/ {Number(producto.price).toFixed(2)} · Stock: {producto.stock}
                      </p>
                      <small>{producto.active ? 'Visible' : 'Oculto'}</small>
                    </div>

                    <div className="admin-actions">
                      <button onClick={() => editarProducto(producto)}>Editar</button>

                      <button onClick={() => cambiarDisponibilidad(producto)}>
                        {producto.active ? 'Ocultar' : 'Mostrar'}
                      </button>

                      <button onClick={() => eliminarProducto(producto.id)}>
                        Eliminar
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : (
            <>
              <h1>Acceso restringido</h1>
              <p>Inicia sesión con una cuenta autorizada para administrar BUMMI.</p>
              <button className="checkout" onClick={() => setVista('login')}>
                Ir al inicio de sesión
              </button>
            </>
          )}
        </section>
      )}

      {mensaje && vista === 'tienda' && <p className="notice">{mensaje}</p>}

      <footer>
        <h2>BUMMI</h2>
        <p>Tu belleza, tu esencia. ♡</p>
        <small>© 2026 BUMMI BEAUTY STORE</small>
      </footer>
    </main>
  )
}

export default Apps
