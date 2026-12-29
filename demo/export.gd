extends SceneTree
var out := PackedByteArray()
var meshes := []
var mats := {}
var mat_ids := {}
var _surf := ""
func _init():
	call_deferred("go")
func go():
	var t = load("res://tracks/sunset_canyon/sunset_canyon.tscn").instantiate()
	root.add_child(t)
	for i in 3: await process_frame
	var info := {sun = [], env = {}}
	walk(t, info)
	var line := []
	for i in t._n:
		var p: Vector3 = t._pos[i]
		var r: Vector3 = t._right[i]
		var u: Vector3 = t._up[i]
		line.append([snappedf(p.x,.01), snappedf(p.y,.01), snappedf(p.z,.01), snappedf(r.x,.001), snappedf(r.y,.001), snappedf(r.z,.001), snappedf(t._hw[i],.01), int(t._in_gap[i]) if t._in_gap.size() else 0])
	var boosts := []
	for b in t.boosts: boosts.append(var_to_str(b))
	info.line = line
	info.step = t._step
	info.boosts = boosts
	info.mats = mats.values()
	info.meshes = meshes
	FileAccess.open("res://web/track.json", FileAccess.WRITE).store_string(JSON.stringify(info))
	FileAccess.open("res://web/track.bin", FileAccess.WRITE).store_buffer(out)
	print("n=", t._n, " step=", t._step, " bytes=", out.size(), " meshes=", meshes.size(), " mats=", mats.size(), " boosts=", boosts.slice(0, 3))
	for id in ["comet", "viper", "bolt"]:
		out = PackedByteArray()
		meshes = []
		var car = load("res://game/car/models/%s.glb" % id).instantiate()
		for node in car.find_children("*", "MeshInstance3D", true, false):
			for s in node.mesh.get_surface_count():
				_surf = node.mesh.surface_get_material(s).resource_name
				add(node.mesh.surface_get_arrays(s), 0, PackedFloat32Array(), str(node.name) + "." + _surf)
		FileAccess.open("res://web/%s.json" % id, FileAccess.WRITE).store_string(JSON.stringify({meshes = meshes}))
		FileAccess.open("res://web/%s.bin" % id, FileAccess.WRITE).store_buffer(out)
	quit()

func mat_of(m) -> int:
	if m == null: return -1
	if mat_ids.has(m): return mat_ids[m]
	var d := {}
	if m is ShaderMaterial:
		d.shader = m.shader.resource_path.get_file().get_basename()
		for u in m.shader.get_shader_uniform_list():
			var v = m.get_shader_parameter(u.name)
			if v is Texture2D: d[u.name] = v.resource_path.get_file()
			elif v is Color: d[u.name] = [v.r, v.g, v.b]
			elif v is Vector3 or v is Vector2: d[u.name] = var_to_str(v)
			elif v != null: d[u.name] = v
		var card = m.get_shader_parameter("card")
		if card is Texture2D: d.card = card.resource_path.get_file()
		var tint = m.get_shader_parameter("tint")
		if tint is Color: d.tint = [tint.r, tint.g, tint.b]
	else:
		d.shader = "std"
		d.color = [m.albedo_color.r, m.albedo_color.g, m.albedo_color.b]
	var key := JSON.stringify(d)
	if not mats.has(key):
		d.id = mats.size()
		mats[key] = d
	mat_ids[m] = mats[key].id
	return mats[key].id

func pad():
	while out.size() % 4: out.append(0)

func add(arr: Array, mat: int, inst: PackedFloat32Array, name: String):
	var v: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	if v.is_empty() or mat < 0: return
	var rec := {name = name, mat = mat, nv = v.size(), at = {}}
	var put = func(key, bytes: PackedByteArray):
		pad()
		rec.at[key] = out.size()
		out.append_array(bytes)
	var f := PackedFloat32Array()
	for p in v: f.append_array([p.x, p.y, p.z])
	put.call("pos", f.to_byte_array())
	if arr[Mesh.ARRAY_NORMAL] != null:
		var b := PackedByteArray()
		for p in arr[Mesh.ARRAY_NORMAL]:
			for c in [p.x, p.y, p.z]: b.append(int(round(c * 127.0)) & 255)
		put.call("nrm", b)
	for k in [[Mesh.ARRAY_TEX_UV, "uv"], [Mesh.ARRAY_TEX_UV2, "uv2"]]:
		if arr[k[0]] != null and arr[k[0]].size():
			var u := PackedFloat32Array()
			for p in arr[k[0]]: u.append_array([p.x, p.y])
			put.call(k[1], u.to_byte_array())
	if arr[Mesh.ARRAY_COLOR] != null and arr[Mesh.ARRAY_COLOR].size():
		var b := PackedByteArray()
		for c in arr[Mesh.ARRAY_COLOR]: b.append_array([c.r8, c.g8, c.b8, c.a8])
		put.call("col", b)
	var idx = arr[Mesh.ARRAY_INDEX]
	if idx != null and idx.size():
		rec.ni = idx.size()
		put.call("idx", idx.to_byte_array())
	if inst.size():
		rec.count = inst.size() / 16
		put.call("inst", inst.to_byte_array())
	meshes.append(rec)

func xf(t: Transform3D) -> Array:
	var b := t.basis
	return [b.x.x, b.x.y, b.x.z, 0, b.y.x, b.y.y, b.y.z, 0, b.z.x, b.z.y, b.z.z, 0, t.origin.x, t.origin.y, t.origin.z, 1]

func walk(n: Node, info):
	if n is Node3D and not n.visible: return
	if n is DirectionalLight3D:
		var d: Vector3 = n.global_basis.z
		info.sun.append({dir = [d.x, d.y, d.z], color = [n.light_color.r, n.light_color.g, n.light_color.b], energy = n.light_energy})
	if n is WorldEnvironment:
		var e: Environment = n.environment
		info.env = {fog = e.fog_enabled, fog_color = [e.fog_light_color.r, e.fog_light_color.g, e.fog_light_color.b], fog_density = e.fog_density, exposure = e.tonemap_exposure, tonemap = e.tonemap_mode, ambient = e.ambient_light_energy}
		if e.sky and e.sky.sky_material:
			var m = e.sky.sky_material
			info.env.sky = m.get_class()
			if m is PanoramaSkyMaterial and m.panorama: info.env.pano = m.panorama.resource_path
			if m is ShaderMaterial:
				info.env.sky_shader = m.shader.resource_path
				var p := {}
				for u in m.shader.get_shader_uniform_list():
					var v = m.get_shader_parameter(u.name)
					p[u.name] = v.resource_path if v is Texture2D else var_to_str(v)
				info.env.sky_params = p
	if n is MeshInstance3D and n.mesh:
		var t: Transform3D = n.global_transform
		var inst := PackedFloat32Array()
		if not t.is_equal_approx(Transform3D.IDENTITY): inst.append_array(xf(t))
		for s in n.mesh.get_surface_count():
			add(n.mesh.surface_get_arrays(s), mat_of(n.get_active_material(s)), inst, str(n.name))
	elif n is MultiMeshInstance3D and n.multimesh:
		var mm: MultiMesh = n.multimesh
		var inst := PackedFloat32Array()
		var count := mm.visible_instance_count if mm.visible_instance_count >= 0 else mm.instance_count
		for i in count: inst.append_array(xf(n.global_transform * mm.get_instance_transform(i)))
		if inst.size():
			for s in mm.mesh.get_surface_count():
				add(mm.mesh.surface_get_arrays(s), mat_of(n.material_override if n.material_override else mm.mesh.surface_get_material(s)), inst, "mm")
	for c in n.get_children():
		walk(c, info)
