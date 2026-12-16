/**
 * lib/jeeSyllabus.ts
 * ------------------
 * Structured Syllabus for JEE (Main) - 2027 (Paper 1, 2A, 2B) +
 * deterministic mapping from `jee_mains` database chapters & question text
 * to exact syllabus topics (e.g., "Current Electricity" -> "Potentiometer",
 * "Metre bridge", "Kirchhoff's laws and applications", etc.).
 */

export interface SyllabusUnit {
  unit: number;
  name: string;
  group?: string;
  topics: string[];
}

export interface SyllabusSubject {
  subject: 'Mathematics' | 'Physics' | 'Chemistry';
  units: SyllabusUnit[];
}

export const JEE_SYLLABUS_METADATA = {
  title: 'Syllabus for JEE (Main) - 2027',
  source_file: '20261024683680768.pdf',
  source_pages: 17,
  scope: [
    'JEE Main Paper 1 (B.E./B.Tech.)',
    'JEE Main Paper 2A (B.Arch.)',
    'JEE Main Paper 2B (B.Planning.)',
  ],
} as const;

export const JEE_MAIN_PAPER1_SYLLABUS: SyllabusSubject[] = [
  {
    subject: 'Mathematics',
    units: [
      {
        unit: 1,
        name: 'Sets, Relations and Functions',
        topics: [
          'Sets and their representation',
          'Union, intersection and complement of sets and their algebraic properties',
          'Power set',
          'Relations and types of relations',
          'Equivalence relations',
          'Functions: one-one, into and onto',
          'Composition of functions',
        ],
      },
      {
        unit: 2,
        name: 'Complex Numbers and Quadratic Equations',
        topics: [
          'Complex numbers as ordered pairs of reals',
          'Representation in a + ib form and in the complex plane',
          'Argand diagram',
          'Algebra of complex numbers',
          'Modulus and argument (amplitude) of a complex number',
          'Quadratic equations in real and complex number systems and their solutions',
          'Relations between roots and coefficients',
          'Nature of roots',
          'Formation of quadratic equations with given roots',
        ],
      },
      {
        unit: 3,
        name: 'Matrices and Determinants',
        topics: [
          'Matrices and algebra of matrices',
          'Types of matrices',
          'Determinants and matrices of order two and three',
          'Evaluation of determinants',
          'Area of triangles using determinants',
          'Adjoint and inverse of a square matrix',
          'Consistency tests and solution of simultaneous linear equations in two or three variables using matrices',
        ],
      },
      {
        unit: 4,
        name: 'Permutations and Combinations',
        topics: [
          'Fundamental principle of counting',
          'Permutations and combinations',
          'Meaning of P(n,r) and C(n,r)',
          'Simple applications',
        ],
      },
      {
        unit: 5,
        name: 'Binomial Theorem and its Simple Applications',
        topics: [
          'Binomial theorem for a positive integral index',
          'General term and middle term',
          'Simple applications',
        ],
      },
      {
        unit: 6,
        name: 'Sequence and Series',
        topics: [
          'Arithmetic progressions',
          'Geometric progressions',
          'Insertion of arithmetic and geometric means between two given numbers',
          'Relation between A.M. and G.M.',
        ],
      },
      {
        unit: 7,
        name: 'Limit, Continuity and Differentiability',
        topics: [
          'Real-valued functions and algebra of functions',
          'Polynomial, rational, trigonometric, logarithmic and exponential functions',
          'Inverse functions',
          'Graphs of simple functions',
          'Limits, continuity and differentiability',
          'Differentiation of sum, difference, product and quotient of two functions',
          'Differentiation of trigonometric, inverse trigonometric, logarithmic, exponential, composite and implicit functions',
          'Derivatives up to order two',
          'Applications of derivatives: rate of change of quantities',
          'Monotonic functions: increasing and decreasing',
          'Maxima and minima of functions of one variable',
        ],
      },
      {
        unit: 8,
        name: 'Integral Calculus',
        topics: [
          'Integral as an anti-derivative',
          'Fundamental integrals involving algebraic, trigonometric, exponential and logarithmic functions',
          'Integration by substitution, parts and partial fractions',
          'Integration using trigonometric identities',
          'Evaluation of simple integrals',
          'Fundamental theorem of calculus',
          'Properties of definite integrals',
          'Evaluation of definite integrals',
          'Areas of regions bounded by simple curves in standard forms',
        ],
      },
      {
        unit: 9,
        name: 'Differential Equations',
        topics: [
          'Ordinary differential equations',
          'Order and degree of differential equations',
          'Solution by separation of variables',
          'Solution of homogeneous differential equations',
          'Solution of linear differential equations',
        ],
      },
      {
        unit: 10,
        name: 'Coordinate Geometry',
        topics: [
          'Cartesian system of rectangular coordinates in a plane',
          'Distance formula and section formula',
          'Locus and its equation',
          'Slope of a line',
          'Parallel and perpendicular lines',
          'Intercepts of a line on coordinate axes',
          'Straight lines: various forms of equations',
          'Intersection of lines and angles between two lines',
          'Conditions for concurrence of three lines',
          'Distance of a point from a line',
          'Coordinates of centroid, orthocentre and circumcentre of a triangle',
          'Circle: standard and general equations, radius and centre',
          'Equation of a circle when endpoints of a diameter are given',
          'Intersection of a line and a circle with centre at the origin',
          'Sections of conics',
          'Conic sections: standard forms of parabola, ellipse and hyperbola',
        ],
      },
      {
        unit: 11,
        name: 'Three Dimensional Geometry',
        topics: [
          'Coordinates of a point in space',
          'Distance between two points',
          'Section formula',
          'Direction ratios and direction cosines',
          'Angle between two intersecting lines',
          'Equation of a line',
          'Skew lines',
          'Shortest distance between skew lines and its equation',
        ],
      },
      {
        unit: 12,
        name: 'Vector Algebra',
        topics: [
          'Vectors and scalars',
          'Addition of vectors',
          'Components of a vector in two and three dimensions',
          'Scalar product',
          'Vector product',
        ],
      },
      {
        unit: 13,
        name: 'Statistics and Probability',
        topics: [
          'Measures of dispersion',
          'Mean, median and mode for grouped and ungrouped data',
          'Standard deviation, variance and mean deviation for grouped and ungrouped data',
          'Probability of an event',
          'Addition and multiplication theorems of probability',
          "Bayes' theorem",
          'Probability distribution of a random variable',
        ],
      },
      {
        unit: 14,
        name: 'Trigonometry',
        topics: [
          'Trigonometric identities and functions',
          'Inverse trigonometric functions and their properties',
        ],
      },
    ],
  },
  {
    subject: 'Physics',
    units: [
      {
        unit: 1,
        name: 'Units and Measurements',
        topics: [
          'Units of measurement and systems of units',
          'SI units',
          'Fundamental and derived units',
          'Least count',
          'Significant figures',
          'Errors in measurement',
          'Dimensions of physical quantities',
          'Dimensional analysis and applications',
        ],
      },
      {
        unit: 2,
        name: 'Kinematics',
        topics: [
          'Frame of reference',
          'Motion in a straight line',
          'Speed and velocity',
          'Uniform and non-uniform motion',
          'Average speed and instantaneous velocity',
          'Uniformly accelerated motion',
          'Velocity-time and position-time graphs',
          'Relations for uniformly accelerated motion',
          'Relative velocity',
          'Motion in a plane',
          'Projectile motion',
          'Uniform circular motion',
        ],
      },
      {
        unit: 3,
        name: 'Laws of Motion',
        topics: [
          'Force and inertia',
          "Newton's first law",
          'Momentum',
          "Newton's second law",
          'Impulse',
          "Newton's third law",
          'Conservation of linear momentum and applications',
          'Equilibrium of concurrent forces',
          'Static and kinetic friction',
          'Laws of friction and rolling friction',
          'Dynamics of uniform circular motion',
          'Centripetal force and applications: vehicle on a level circular road and banked road',
        ],
      },
      {
        unit: 4,
        name: 'Work, Energy and Power',
        topics: [
          'Work done by constant and variable forces',
          'Kinetic and potential energies',
          'Work-energy theorem',
          'Power',
          'Potential energy of a spring',
          'Conservation of mechanical energy',
          'Conservative and non-conservative forces',
          'Motion in a vertical circle',
          'Elastic and inelastic collisions in one and two dimensions',
        ],
      },
      {
        unit: 5,
        name: 'Rotational Motion',
        topics: [
          'Centre of mass of a two-particle system and rigid body',
          'Basic concepts of rotational motion',
          'Moment of a force and torque',
          'Angular momentum, conservation and applications',
          'Moment of inertia and radius of gyration',
          'Moments of inertia of simple geometrical objects',
          'Parallel and perpendicular axes theorems and applications',
          'Equilibrium of rigid bodies',
          'Rigid-body rotation and equations of rotational motion',
          'Comparison of linear and rotational motions',
        ],
      },
      {
        unit: 6,
        name: 'Gravitation',
        topics: [
          'Universal law of gravitation',
          'Acceleration due to gravity and variation with altitude and depth',
          "Kepler's laws of planetary motion",
          'Gravitational potential energy and potential',
          'Escape velocity',
          'Satellite motion, orbital velocity, time period and energy',
        ],
      },
      {
        unit: 7,
        name: 'Properties of Solids and Liquids',
        topics: [
          'Elastic behaviour and stress-strain relationship',
          "Hooke's law",
          "Young's modulus, bulk modulus and modulus of rigidity",
          'Pressure due to a fluid column',
          "Pascal's law and applications",
          'Effect of gravity on fluid pressure',
          "Viscosity, Stokes' law and terminal velocity",
          'Streamline and turbulent flow; critical velocity',
          "Bernoulli's principle and applications",
          'Surface energy and surface tension',
          'Angle of contact',
          'Excess pressure across a curved surface',
          'Applications of surface tension: drops, bubbles and capillary rise',
          'Heat and temperature',
          'Thermal expansion',
          'Specific heat capacity and calorimetry',
          'Change of state and latent heat',
          'Heat transfer: conduction, convection and radiation',
        ],
      },
      {
        unit: 8,
        name: 'Thermodynamics',
        topics: [
          'Thermal equilibrium and concept of temperature',
          'Zeroth law of thermodynamics',
          'Heat, work and internal energy',
          'First law of thermodynamics',
          'Isothermal and adiabatic processes',
          'Second law of thermodynamics',
          'Reversible and irreversible processes',
        ],
      },
      {
        unit: 9,
        name: 'Kinetic Theory of Gases',
        topics: [
          'Equation of state of a perfect gas',
          'Work done on compressing a gas',
          'Assumptions of kinetic theory of gases',
          'Kinetic theory concept of pressure',
          'Kinetic interpretation of temperature',
          'RMS speed of gas molecules',
          'Degrees of freedom',
          'Law of equipartition of energy and applications to specific heat capacities',
          'Mean free path',
          "Avogadro's number",
        ],
      },
      {
        unit: 10,
        name: 'Oscillations and Waves',
        topics: [
          'Oscillations and periodic motion',
          'Time period, frequency and displacement as a function of time',
          'Periodic functions',
          'Simple harmonic motion and its equation',
          'Phase',
          'Spring oscillations: restoring force and force constant',
          'Energy in SHM: kinetic and potential energies',
          'Simple pendulum and derivation of time period',
          'Wave motion',
          'Longitudinal and transverse waves',
          'Speed of travelling waves',
          'Displacement relation for a progressive wave',
          'Superposition and reflection of waves',
          'Standing waves in strings and organ pipes',
          'Fundamental mode and harmonics',
          'Beats',
        ],
      },
      {
        unit: 11,
        name: 'Electrostatics',
        topics: [
          'Electric charges and conservation of charge',
          "Coulomb's law and forces between point charges",
          'Forces between multiple charges and superposition principle',
          'Continuous charge distribution',
          'Electric field due to a point charge and electric field lines',
          'Electric dipole, field due to a dipole and torque in a uniform electric field',
          "Electric flux and Gauss's law",
          "Applications of Gauss's law: infinitely long uniformly charged straight wire, infinite plane sheet and thin spherical shell",
          'Electric potential due to point charge, dipole and system of charges',
          'Potential difference and equipotential surfaces',
          'Electrical potential energy of two point charges and an electric dipole in an electrostatic field',
          'Conductors and insulators',
          'Dielectrics and electric polarization',
          'Capacitors and capacitance',
          'Series and parallel combinations of capacitors',
          'Parallel-plate capacitor with and without dielectric',
          'Energy stored in a capacitor',
        ],
      },
      {
        unit: 12,
        name: 'Current Electricity',
        topics: [
          'Electric current',
          'Drift velocity, mobility and their relation with electric current',
          "Ohm's law",
          'Electrical resistance',
          'I-V characteristics of Ohmic and non-Ohmic conductors',
          'Electrical energy and power',
          'Electrical resistivity and conductivity',
          'Series and parallel combinations of resistors',
          'Temperature dependence of resistance',
          'Internal resistance, potential difference and EMF of a cell',
          'Cells in series and parallel',
          "Kirchhoff's laws and applications",
          'Wheatstone bridge',
          'Metre bridge',
          'Potentiometer and comparison of EMF / internal resistance',
        ],
      },
      {
        unit: 13,
        name: 'Magnetic Effects of Current and Magnetism',
        topics: [
          'Biot-Savart law and application to a current-carrying circular loop',
          "Ampere's law and applications to an infinitely long straight wire and solenoid",
          'Force on a moving charge in uniform magnetic and electric fields',
          'Force on a current-carrying conductor in a uniform magnetic field',
          'Force between two parallel current-carrying conductors; definition of ampere',
          'Torque on a current loop in a uniform magnetic field',
          'Moving-coil galvanometer, sensitivity and conversion to ammeter and voltmeter',
          'Current loop as magnetic dipole and magnetic dipole moment',
          'Bar magnet as equivalent solenoid',
          'Magnetic field lines',
          'Magnetic field due to a bar magnet along and perpendicular to its axis',
          'Torque on magnetic dipole in uniform magnetic field',
          'Para-, dia- and ferromagnetic substances with examples',
          'Effect of temperature on magnetic properties',
        ],
      },
      {
        unit: 14,
        name: 'Electromagnetic Induction and Alternating Currents',
        topics: [
          "Faraday's law",
          'Induced EMF and current',
          "Lenz's law",
          'Eddy currents',
          'Self and mutual inductance',
          'Alternating currents',
          'Peak and RMS values of AC current and voltage',
          'Reactance and impedance',
          'LCR series circuit and resonance',
          'Power in AC circuits and wattless current',
          'AC generator and transformer',
        ],
      },
      {
        unit: 15,
        name: 'Electromagnetic Waves',
        topics: [
          'Displacement current',
          'Electromagnetic waves and characteristics',
          'Transverse nature of electromagnetic waves',
          'Electromagnetic spectrum: radio waves, microwaves, infrared, visible, ultraviolet, X-rays and gamma rays',
          'Applications of electromagnetic waves',
        ],
      },
      {
        unit: 16,
        name: 'Optics',
        topics: [
          'Reflection of light and spherical mirrors',
          'Mirror formula',
          'Refraction at plane and spherical surfaces',
          'Thin lens formula and lens maker formula',
          'Total internal reflection and applications',
          'Magnification and power of a lens',
          'Combination of thin lenses in contact',
          'Refraction through a prism',
          'Microscope and astronomical telescope (reflecting and refracting) and magnifying powers',
          "Wavefront and Huygens' principle",
          "Laws of reflection and refraction using Huygens' principle",
          "Interference and Young's double-slit experiment",
          'Expression for fringe width',
          'Coherent sources and sustained interference',
          'Single-slit diffraction and width of central maximum',
          'Polarization and plane-polarized light',
          "Brewster's law",
          'Uses of plane-polarized light and Polaroid',
        ],
      },
      {
        unit: 17,
        name: 'Dual Nature of Matter and Radiation',
        topics: [
          'Dual nature of radiation',
          'Photoelectric effect',
          "Hertz and Lenard's observations",
          "Einstein's photoelectric equation",
          'Particle nature of light',
          'Matter waves and wave nature of particles',
          'de Broglie relation',
        ],
      },
      {
        unit: 18,
        name: 'Atoms and Nuclei',
        topics: [
          'Alpha-particle scattering experiment',
          "Rutherford's atomic model",
          'Bohr model and energy levels',
          'Hydrogen spectrum',
          'Composition and size of nucleus',
          'Atomic masses',
          'Mass-energy relation',
          'Mass defect',
          'Binding energy per nucleon and variation with mass number',
          'Nuclear fission and fusion',
        ],
      },
      {
        unit: 19,
        name: 'Electronic Devices',
        topics: [
          'Semiconductors',
          'Semiconductor diode and I-V characteristics in forward and reverse bias',
          'Diode as rectifier',
          'I-V characteristics of LED, photodiode and solar cell',
          'Zener diode and voltage regulation',
          'Logic gates: OR, AND, NOT, NAND and NOR',
        ],
      },
      {
        unit: 20,
        name: 'Experimental Skills',
        topics: [
          'Vernier calipers: measuring internal and external diameter and depth of a vessel',
          'Screw gauge: determining thickness/diameter of a thin sheet or wire',
          'Simple pendulum: dissipation of energy by plotting square of amplitude against time',
          'Metre scale: finding mass of an object using the principle of moments',
          "Young's modulus of a metallic wire",
          'Surface tension of water by capillary rise and effect of detergents',
          'Coefficient of viscosity of a liquid by terminal velocity of a spherical body',
          'Speed of sound in air at room temperature using a resonance tube',
          'Specific heat capacity of a solid and a liquid by method of mixtures',
          'Resistivity of a wire using a metre bridge',
          "Resistance of a wire using Ohm's law",
          'Resistance and figure of merit of a galvanometer by half-deflection method',
          'Focal length of convex mirror, concave mirror and convex lens using parallax method',
          'Plot of angle of deviation versus angle of incidence for a triangular prism',
          'Refractive index of a glass slab using a travelling microscope',
          'Characteristic curves of a p-n junction diode in forward and reverse bias',
          'Characteristic curves of a Zener diode and finding reverse breakdown voltage',
          'Identification of diode, LED, resistor and capacitor from a mixed collection',
        ],
      },
    ],
  },
  {
    subject: 'Chemistry',
    units: [
      {
        unit: 1,
        group: 'physical_chemistry',
        name: 'Some Basic Concepts in Chemistry',
        topics: [
          'Matter and its nature',
          "Dalton's atomic theory",
          'Atom, molecule, element and compound',
          'Laws of chemical combination',
          'Atomic and molecular masses',
          'Mole concept and molar mass',
          'Percentage composition',
          'Empirical and molecular formulae',
          'Chemical equations and stoichiometry',
        ],
      },
      {
        unit: 2,
        group: 'physical_chemistry',
        name: 'Atomic Structure',
        topics: [
          'Nature of electromagnetic radiation',
          'Photoelectric effect',
          'Hydrogen atom spectrum',
          'Bohr model: postulates, electron energy and orbital radii',
          'Limitations of Bohr model',
          'Dual nature of matter and de Broglie relationship',
          'Heisenberg uncertainty principle',
          'Elementary ideas of quantum mechanics',
          'Quantum mechanical model and important features',
          'Atomic orbitals as one-electron wave functions',
          'Radial variation for 1s and 2s orbitals',
          'Principal, angular momentum and magnetic quantum numbers and significance',
          'Shapes of s, p and d orbitals',
          'Electron spin and spin quantum number',
          "Aufbau principle, Pauli exclusion principle and Hund's rule",
          'Electronic configurations and extra stability of half-filled and completely filled orbitals',
        ],
      },
      {
        unit: 3,
        group: 'physical_chemistry',
        name: 'Chemical Bonding and Molecular Structure',
        topics: [
          'Kossel-Lewis approach',
          'Ionic and covalent bonds',
          'Formation of ionic bonds and factors affecting formation',
          'Calculation of lattice enthalpy',
          "Electronegativity and Fajans' rule",
          'Dipole moment',
          'VSEPR theory and shapes of simple molecules',
          'Valence bond theory',
          'Hybridization involving s, p and d orbitals',
          'Resonance',
          'Molecular orbital theory and LCAOs',
          'Bonding and antibonding molecular orbitals',
          'Sigma and pi bonds',
          'Molecular orbital configurations of homonuclear diatomic molecules',
          'Bond order, bond length and bond energy',
          'Elementary idea of metallic bonding',
          'Hydrogen bonding and applications',
        ],
      },
      {
        unit: 4,
        group: 'physical_chemistry',
        name: 'Chemical Thermodynamics',
        topics: [
          'System and surroundings',
          'Extensive and intensive properties',
          'State functions and entropy',
          'Types of processes',
          'First law: work, heat, internal energy and enthalpy',
          'Heat capacity and molar heat capacity',
          "Hess's law of constant heat summation",
          'Enthalpies of bond dissociation, combustion, formation, atomization, sublimation, phase transition, hydration, ionization and solution',
          'Second law of thermodynamics',
          'Spontaneity; ΔS of universe and ΔG of system as criteria',
          'Standard Gibbs energy change and equilibrium constant',
        ],
      },
      {
        unit: 5,
        group: 'physical_chemistry',
        name: 'Solutions',
        topics: [
          'Concentration expressions: molality, molarity, mole fraction and percentage by volume and mass',
          "Vapour pressure of solutions and Raoult's law",
          'Ideal and non-ideal solutions',
          'Vapour pressure-composition plots',
          'Colligative properties of dilute solutions: relative lowering of vapour pressure, depression of freezing point, elevation of boiling point and osmotic pressure',
          'Molecular mass determination using colligative properties',
          "Abnormal molar mass and van't Hoff factor",
        ],
      },
      {
        unit: 6,
        group: 'physical_chemistry',
        name: 'Equilibrium',
        topics: [
          'Dynamic equilibrium',
          'Physical equilibria: solid-liquid, liquid-gas, gas-gas and solid-gas',
          "Henry's law",
          'Characteristics of physical equilibria',
          'Chemical equilibrium law',
          'Equilibrium constants Kp and Kc and significance',
          'Significance of ΔG and ΔG° in chemical equilibrium',
          'Effects of concentration, pressure, temperature and catalyst',
          "Le Chatelier's principle",
          'Weak and strong electrolytes',
          'Ionization of electrolytes',
          'Arrhenius, Bronsted-Lowry and Lewis acid-base concepts',
          'Acid-base equilibria including multistage ionization and ionization constants',
          'Ionization of water and pH scale',
          'Common ion effect',
          'Salt hydrolysis and pH of solutions',
          'Solubility of sparingly soluble salts and solubility products',
          'Buffer solutions',
        ],
      },
      {
        unit: 7,
        group: 'physical_chemistry',
        name: 'Redox Reactions and Electrochemistry',
        topics: [
          'Electronic concepts of oxidation and reduction',
          'Redox reactions and oxidation number',
          'Rules for assigning oxidation numbers',
          'Balancing redox reactions',
          'Electrolytic and metallic conduction',
          'Conductance in electrolytic solutions',
          'Molar conductivity and variation with concentration',
          "Kohlrausch's law and applications",
          'Electrolytic and galvanic cells',
          'Types of electrodes and electrode potentials including standard electrode potential',
          'Half-cell and cell reactions',
          'EMF of a galvanic cell and measurement',
          'Nernst equation and applications',
          'Relationship between cell potential and Gibbs energy change',
          'Dry cell, lead accumulator and fuel cells',
        ],
      },
      {
        unit: 8,
        group: 'physical_chemistry',
        name: 'Chemical Kinetics',
        topics: [
          'Rate of chemical reaction',
          'Factors affecting reaction rate: concentration, temperature, pressure and catalyst',
          'Elementary and complex reactions',
          'Order and molecularity',
          'Rate law and rate constant with units',
          'Differential and integral forms of zero- and first-order reactions',
          'Characteristics and half-lives of zero- and first-order reactions',
          'Effect of temperature on reaction rates',
          'Arrhenius theory and activation energy calculation',
          'Collision theory of bimolecular gaseous reactions',
        ],
      },
      {
        unit: 9,
        group: 'inorganic_chemistry',
        name: 'Classification of Elements and Periodicity in Properties',
        topics: [
          'Modern periodic law and present form of periodic table',
          's, p, d and f block elements',
          'Periodic trends: atomic and ionic radii',
          'Ionization enthalpy',
          'Electron gain enthalpy',
          'Valence and oxidation states',
          'Chemical reactivity',
        ],
      },
      {
        unit: 10,
        group: 'inorganic_chemistry',
        name: 'p-Block Elements',
        topics: [
          'Groups 13 to 18',
          'Electronic configuration',
          'General trends in physical and chemical properties across periods and down groups',
          'Unique behaviour of the first element in each group',
        ],
      },
      {
        unit: 11,
        group: 'inorganic_chemistry',
        name: 'd- and f-Block Elements',
        topics: [
          'Transition elements: general introduction, electronic configuration, occurrence and characteristics',
          'First-row transition-element trends: physical properties, ionization enthalpy, oxidation states, atomic radii, colour, catalytic behaviour, magnetic properties and complex formation',
          'Interstitial compounds and alloy formation',
          'Preparation, properties and uses of K2Cr2O7 and KMnO4',
          'Lanthanoids: electronic configuration, oxidation states and lanthanoid contraction',
          'Actinoids: electronic configuration and oxidation states',
        ],
      },
      {
        unit: 12,
        group: 'inorganic_chemistry',
        name: 'Coordination Compounds',
        topics: [
          'Introduction to coordination compounds',
          "Werner's theory",
          'Ligands, coordination number and denticity',
          'Chelation',
          'IUPAC nomenclature of mononuclear coordination compounds',
          'Isomerism',
          'Valence bond approach',
          'Basic ideas of crystal field theory',
          'Colour and magnetic properties',
          'Importance in qualitative analysis, extraction of metals and biological systems',
        ],
      },
      {
        unit: 13,
        group: 'organic_chemistry',
        name: 'Purification and Characterisation of Organic Compounds',
        topics: [
          'Crystallization, sublimation, distillation, differential extraction and chromatography: principles and applications',
          'Qualitative detection of nitrogen, sulphur, phosphorus and halogens',
          'Basic quantitative estimation of carbon, hydrogen, nitrogen, halogens, sulphur and phosphorus',
          'Empirical and molecular formula calculations',
          'Numerical problems in organic quantitative analysis',
        ],
      },
      {
        unit: 14,
        group: 'organic_chemistry',
        name: 'Some Basic Principles of Organic Chemistry',
        topics: [
          'Tetravalency of carbon',
          'Shapes of simple molecules and s/p hybridization',
          'Classification by functional groups and compounds containing halogens, oxygen, nitrogen and sulphur',
          'Homologous series',
          'Structural and stereoisomerism',
          'Trivial and IUPAC nomenclature',
          'Homolytic and heterolytic bond fission',
          'Free radicals, carbocations and carbanions',
          'Stability of carbocations and free radicals',
          'Electrophiles and nucleophiles',
          'Inductive, electromeric, resonance and hyperconjugation effects',
          'Substitution, addition, elimination and rearrangement reactions',
        ],
      },
      {
        unit: 15,
        group: 'organic_chemistry',
        name: 'Hydrocarbons',
        topics: [
          'Classification, isomerism, IUPAC nomenclature, preparation, properties and reactions',
          'Alkanes: conformations, Sawhorse and Newman projections of ethane, halogenation mechanism',
          'Alkenes: geometrical isomerism and electrophilic addition mechanism',
          'Alkene additions: hydrogen, halogens, water and hydrogen halides',
          "Markovnikov's rule and peroxide effect",
          'Ozonolysis and polymerization',
          'Alkynes: acidic character and addition of hydrogen, halogens, water and hydrogen halides',
          'Alkyne polymerization',
          'Aromatic hydrocarbons: nomenclature, benzene structure and aromaticity',
          'Electrophilic substitution, halogenation and nitration of benzene',
          'Friedel-Crafts alkylation and acylation',
          'Directive influence of functional groups in monosubstituted benzene',
        ],
      },
      {
        unit: 16,
        group: 'organic_chemistry',
        name: 'Organic Compounds Containing Halogens',
        topics: [
          'General methods of preparation, properties and reactions',
          'Nature of C-X bond',
          'Substitution reaction mechanisms',
          'Uses and environmental effects of chloroform, iodoform, freons and DDT',
        ],
      },
      {
        unit: 17,
        group: 'organic_chemistry',
        name: 'Organic Compounds Containing Oxygen',
        topics: [
          'General methods of preparation, properties, reactions and uses',
          'Alcohols: identification of primary, secondary and tertiary alcohols; dehydration mechanism',
          'Phenols: acidic nature; electrophilic substitution, halogenation, nitration, sulphonation and Reimer-Tiemann reaction',
          'Ethers: structure',
          'Aldehydes and ketones: nature of carbonyl group and nucleophilic addition to C=O',
          'Relative reactivities of aldehydes and ketones',
          'Addition of HCN, NH3 and derivatives',
          'Grignard reagent',
          'Oxidation and reduction: Wolff-Kishner and Clemmensen',
          'Acidity of alpha-hydrogen',
          'Aldol condensation, Cannizzaro reaction and haloform reaction',
          'Tests distinguishing aldehydes and ketones',
          'Carboxylic acids: acidic strength and factors affecting it',
        ],
      },
      {
        unit: 18,
        group: 'organic_chemistry',
        name: 'Organic Compounds Containing Nitrogen',
        topics: [
          'General methods of preparation, properties, reactions and uses',
          'Amines: nomenclature, classification, structure and basic character',
          'Identification of primary, secondary and tertiary amines',
          'Diazonium salts and importance in synthetic organic chemistry',
        ],
      },
      {
        unit: 19,
        group: 'organic_chemistry',
        name: 'Biomolecules',
        topics: [
          'Introduction and importance of biomolecules',
          'Carbohydrates: classification, aldoses and ketoses',
          'Glucose, fructose and constituent monosaccharides of sucrose, lactose and maltose',
          'Proteins: alpha-amino acids, peptide bond and polypeptides',
          'Primary, secondary, tertiary and quaternary protein structures',
          'Denaturation of proteins and enzymes',
          'Vitamins: classification and functions',
          'DNA and RNA: chemical constitution and biological functions',
          'Hormones: general introduction',
        ],
      },
      {
        unit: 20,
        group: 'practical_chemistry',
        name: 'Principles Related to Practical Chemistry',
        topics: [
          'Detection of nitrogen, sulphur and halogens in organic compounds',
          'Detection of hydroxyl, carbonyl, carboxyl and amino groups',
          "Preparation chemistry: Mohr's salt and potash alum",
          'Preparation chemistry: acetanilide, p-nitroacetanilide, aniline yellow and iodoform',
          'Titrimetric exercises: acids, bases and indicators',
          'Oxalic acid versus KMnO4 titration',
          "Mohr's salt versus KMnO4 titration",
          'Qualitative salt analysis cations: Pb2+, Cu2+, Al3+, Fe3+, Zn2+, Ni2+, Ca2+, Ba2+, Mg2+, NH4+',
          'Qualitative salt analysis anions: CO3^2-, S^2-, SO4^2-, NO3-, NO2-, Cl-, Br-, I-',
          'Enthalpy of solution of CuSO4',
          'Enthalpy of neutralization of strong acid and strong base',
          'Preparation of lyophilic and lyophobic sols',
          'Kinetic study of iodide ions with hydrogen peroxide at room temperature',
        ],
      },
    ],
  },
];

/**
 * Maps `jee_mains.chapter` values -> Syllabus unit name(s) for exact sub-topic matching.
 */
export const DB_CHAPTER_TO_SYLLABUS_UNITS: Record<string, string[]> = {
  // Physics
  'Units & Measurements': ['Units and Measurements', 'Experimental Skills'],
  'Vector Algebra': ['Vector Algebra', 'Kinematics'],
  'Motion in a Straight Line': ['Kinematics'],
  'Motion in a Plane': ['Kinematics'],
  'Circular Motion': ['Kinematics', 'Laws of Motion'],
  'Laws of Motion': ['Laws of Motion'],
  'Work Power & Energy': ['Work, Energy and Power'],
  'Center of Mass and Collision': ['Rotational Motion', 'Work, Energy and Power'],
  'Rotational Motion': ['Rotational Motion'],
  'Gravitation': ['Gravitation'],
  'Properties of Matter': ['Properties of Solids and Liquids'],
  'Heat and Thermodynamics': ['Thermodynamics', 'Kinetic Theory of Gases', 'Properties of Solids and Liquids'],
  'Simple Harmonic Motion': ['Oscillations and Waves'],
  'Waves': ['Oscillations and Waves'],
  'Electrostatics': ['Electrostatics'],
  'Capacitor': ['Electrostatics'],
  'Current Electricity': ['Current Electricity'],
  'Magnetic Effect of Current': ['Magnetic Effects of Current and Magnetism'],
  'Magnetic Properties of Matter': ['Magnetic Effects of Current and Magnetism'],
  'Electromagnetic Induction': ['Electromagnetic Induction and Alternating Currents'],
  'Alternating Current': ['Electromagnetic Induction and Alternating Currents'],
  'Electromagnetic Waves': ['Electromagnetic Waves'],
  'Geometrical Optics': ['Optics'],
  'Wave Optics': ['Optics'],
  'Dual Nature of Radiation': ['Dual Nature of Matter and Radiation'],
  'Atoms and Nuclei': ['Atoms and Nuclei'],
  'Semiconductor': ['Electronic Devices'],
  'Communication Systems': ['Electromagnetic Waves'],

  // Chemistry
  'Some Basic Concepts of Chemistry': ['Some Basic Concepts in Chemistry'],
  'Structure of Atom': ['Atomic Structure'],
  'Chemical Bonding & Molecular Structure': ['Chemical Bonding and Molecular Structure'],
  'Thermodynamics': ['Chemical Thermodynamics'],
  'Solutions': ['Solutions'],
  'Chemical Equilibrium': ['Equilibrium'],
  'Ionic Equilibrium': ['Equilibrium'],
  'Redox Reactions': ['Redox Reactions and Electrochemistry'],
  'Electrochemistry': ['Redox Reactions and Electrochemistry'],
  'Chemical Kinetics and Nuclear Chemistry': ['Chemical Kinetics'],
  'Periodic Table & Periodicity': ['Classification of Elements and Periodicity in Properties'],
  'p-Block Elements': ['p-Block Elements'],
  'd and f Block Elements': ['d- and f-Block Elements'],
  'Coordination Compounds': ['Coordination Compounds'],
  'Basics of Organic Chemistry': ['Some Basic Principles of Organic Chemistry'],
  'Practical Organic Chemistry': ['Purification and Characterisation of Organic Compounds', 'Principles Related to Practical Chemistry'],
  'Hydrocarbons': ['Hydrocarbons'],
  'Haloalkanes and Haloarenes': ['Organic Compounds Containing Halogens'],
  'Alcohols, Phenols and Ethers': ['Organic Compounds Containing Oxygen'],
  'Aldehydes, Ketones and Carboxylic Acids': ['Organic Compounds Containing Oxygen'],
  'Compounds Containing Nitrogen': ['Organic Compounds Containing Nitrogen'],
  'Biomolecules': ['Biomolecules'],
  'Salt Analysis': ['Principles Related to Practical Chemistry'],
  'Surface Chemistry': ['Principles Related to Practical Chemistry'],
  's-Block Elements': ['Classification of Elements and Periodicity in Properties'],
  'Hydrogen': ['Some Basic Concepts in Chemistry'],
  'Solid State': ['Solutions'],
  'Gaseous State': ['Some Basic Concepts in Chemistry'],
  'Isolation of Elements': ['d- and f-Block Elements'],
  'Polymers': ['Biomolecules'],
  'Environmental Chemistry': ['Some Basic Concepts in Chemistry'],
  'Chemistry in Everyday Life': ['Biomolecules'],

  // Maths
  'Sets and Relations': ['Sets, Relations and Functions'],
  'Functions': ['Sets, Relations and Functions', 'Limit, Continuity and Differentiability'],
  'Complex Numbers': ['Complex Numbers and Quadratic Equations'],
  'Quadratic Equation and Inequalities': ['Complex Numbers and Quadratic Equations'],
  'Matrices and Determinants': ['Matrices and Determinants'],
  'Permutations and Combinations': ['Permutations and Combinations'],
  'Binomial Theorem': ['Binomial Theorem and its Simple Applications'],
  'Sequences and Series': ['Sequence and Series'],
  'Limits, Continuity and Differentiability': ['Limit, Continuity and Differentiability'],
  'Differentiation': ['Limit, Continuity and Differentiability'],
  'Application of Derivatives': ['Limit, Continuity and Differentiability'],
  'Definite Integration': ['Integral Calculus'],
  'Area Under The Curves': ['Integral Calculus'],
  'Differential Equations': ['Differential Equations'],
  'Straight Lines and Pair of Straight Lines': ['Coordinate Geometry'],
  'Circle': ['Coordinate Geometry'],
  'Parabola': ['Coordinate Geometry'],
  'Ellipse': ['Coordinate Geometry'],
  'Hyperbola': ['Coordinate Geometry'],
  '3D Geometry': ['Three Dimensional Geometry'],
  'Statistics': ['Statistics and Probability'],
  'Probability': ['Statistics and Probability'],
  'Trigonometric Ratio and Identites': ['Trigonometry'],
  'Trigonometric Equations': ['Trigonometry'],
  'Inverse Trigonometric Functions': ['Trigonometry'],
  'Properties of Triangle': ['Trigonometry'],
  'Height and Distance': ['Trigonometry'],
  'Logarithm': ['Sets, Relations and Functions'],
  'Mathematical Induction': ['Sequence and Series'],
  'Mathematical Reasoning': ['Sets, Relations and Functions'],
};

/**
 * High-precision domain keyword boosters so short/abbreviated JEE questions
 * (like "potentiometer", "null point", "KVL", "Wheatstone", "SN1", "Aldol", "Bayes")
 * map directly to the exact syllabus topic.
 */
const TOPIC_KEYWORD_OVERRIDES: Array<{
  topicMatch: string;
  keywords: string[];
}> = [
  { topicMatch: 'Potentiometer', keywords: ['potentiometer', 'potential gradient', 'null point', 'jockey', 'balancing length'] },
  { topicMatch: 'Metre bridge', keywords: ['metre bridge', 'meter bridge', 'slide wire bridge'] },
  { topicMatch: 'Wheatstone bridge', keywords: ['wheatstone', 'balanced bridge'] },
  { topicMatch: "Kirchhoff's laws", keywords: ['kirchhoff', 'kcl', 'kvl', 'loop law', 'junction rule', 'nodal'] },
  { topicMatch: 'Drift velocity', keywords: ['drift velocity', 'mobility', 'relaxation time'] },
  { topicMatch: 'Internal resistance', keywords: ['internal resistance', 'terminal voltage', 'terminal potential', 'emf of a cell'] },
  { topicMatch: 'Cells in series and parallel', keywords: ['cells in series', 'cells in parallel', 'identical cells', 'equivalent emf'] },
  { topicMatch: 'Temperature dependence of resistance', keywords: ['temperature coefficient', 'alpha', 'resistivity increases'] },
  { topicMatch: 'Parallel-plate capacitor', keywords: ['dielectric slab', 'parallel plate capacitor', 'plate separation', 'inserted between plates'] },
  { topicMatch: 'Series and parallel combinations of capacitors', keywords: ['equivalent capacitance', 'capacitors in series', 'capacitors in parallel', 'common potential'] },
  { topicMatch: 'Gauss', keywords: ['gauss', 'gaussian surface', 'electric flux', 'enclosed charge'] },
  { topicMatch: 'Electric dipole', keywords: ['dipole', 'dipole moment', 'equatorial', 'axial line'] },
  { topicMatch: 'Biot-Savart law', keywords: ['biot-savart', 'circular loop', 'axis of a circular', 'magnetic field at centre'] },
  { topicMatch: "Ampere's law", keywords: ['ampere', 'solenoid', 'toroid', 'infinitely long straight wire'] },
  { topicMatch: 'Moving-coil galvanometer', keywords: ['galvanometer', 'shunt', 'ammeter', 'voltmeter', 'current sensitivity'] },
  { topicMatch: 'LCR series circuit', keywords: ['lcr', 'rlc', 'impedance', 'resonance', 'quality factor', 'power factor', 'phase difference'] },
  { topicMatch: 'Self and mutual inductance', keywords: ['self inductance', 'mutual inductance', 'inductor', 'henry', 'flux linkage'] },
  { topicMatch: "Faraday's law", keywords: ['faraday', 'motional emf', 'magnetic flux changes', 'induced emf'] },
  { topicMatch: 'Lens maker formula', keywords: ['lens maker', 'radii of curvature', 'focal length of lens', 'plano-convex', 'equiconvex'] },
  { topicMatch: 'Young\'s double-slit', keywords: ['ydse', 'double slit', 'fringe width', 'path difference', 'coherent', 'maxima', 'minima'] },
  { topicMatch: 'Single-slit diffraction', keywords: ['diffraction', 'central maximum', 'angular width', 'slit width'] },
  { topicMatch: 'Photoelectric effect', keywords: ['photoelectric', 'work function', 'stopping potential', 'threshold frequency', 'photocurrent'] },
  { topicMatch: 'Bohr model', keywords: ['bohr', 'rydberg', 'lyman', 'balmer', 'paschen', 'excited state', 'transition'] },
  { topicMatch: 'Logic gates', keywords: ['logic gate', 'nand', 'nor', 'xor', 'truth table', 'boolean'] },
  { topicMatch: 'Zener diode', keywords: ['zener', 'breakdown voltage', 'voltage regulator'] },
  { topicMatch: 'Moment of inertia', keywords: ['moment of inertia', 'radius of gyration', 'parallel axis', 'perpendicular axis'] },
  { topicMatch: 'Angular momentum', keywords: ['angular momentum', 'conservation of angular', 'torque', 'rolling without slipping'] },
  { topicMatch: 'Projectile motion', keywords: ['projectile', 'range', 'time of flight', 'maximum height', 'trajectory'] },
  { topicMatch: 'Bernoulli', keywords: ['bernoulli', 'venturimeter', 'efflux', 'torricelli', 'streamline'] },
  { topicMatch: 'Stokes', keywords: ['stokes', 'terminal velocity', 'viscous drag', 'viscosity'] },
  { topicMatch: 'Isothermal and adiabatic', keywords: ['isothermal', 'adiabatic', 'polytropic', 'cp/cv', 'gamma'] },
  { topicMatch: 'Aldol condensation', keywords: ['aldol', 'alpha hydrogen', 'alpha-hydrogen', 'beta-hydroxy'] },
  { topicMatch: 'Cannizzaro', keywords: ['cannizzaro', 'disproportionation of aldehyde'] },
  { topicMatch: 'Haloform', keywords: ['haloform', 'iodoform', 'chi3'] },
  { topicMatch: 'Markovnikov', keywords: ['markovnikov', 'peroxide effect', 'kharasch', 'anti-markovnikov'] },
  { topicMatch: 'VSEPR', keywords: ['vsepr', 'hybridization', 'hybridisation', 'lone pair', 'geometry', 'trigonal bipyramidal', 'square planar'] },
  { topicMatch: 'Molecular orbital theory', keywords: ['molecular orbital', 'bond order', 'paramagnetic', 'diamagnetic', 'lcao'] },
  { topicMatch: 'Crystal field theory', keywords: ['crystal field', 'cfse', 't2g', 'eg', 'high spin', 'low spin', 'spectrochemical'] },
  { topicMatch: 'Nernst equation', keywords: ['nernst', 'cell potential', 'e_cell', 'emf of cell', 'standard electrode'] },
  { topicMatch: 'Colligative properties', keywords: ['osmotic pressure', 'elevation in boiling', 'depression in freezing', 'raoult', 'vant hoff', "van't hoff", 'colligative'] },
  { topicMatch: 'Buffer solutions', keywords: ['buffer', 'henderson', 'pka', 'pkb'] },
  { topicMatch: 'Solubility of sparingly soluble', keywords: ['ksp', 'solubility product', 'sparingly soluble', 'precipitate'] },
  { topicMatch: 'Order and molecularity', keywords: ['first order', 'zero order', 'half life', 'half-life', 'rate constant', 'rate law'] },
  { topicMatch: 'Arrhenius theory', keywords: ['arrhenius', 'activation energy', 'ea/r'] },
  { topicMatch: 'Skew lines', keywords: ['skew lines', 'shortest distance', 'direction ratios', 'direction cosines'] },
  { topicMatch: 'Bayes', keywords: ['bayes', 'conditional probability', 'posterior'] },
  { topicMatch: 'Definite integrals', keywords: ['definite integral', 'king property', 'walli', 'leibniz', 'limits of integration'] },
  { topicMatch: 'Integration by substitution', keywords: ['by parts', 'partial fraction', 'substitution', 'indefinite integral'] },
  { topicMatch: 'Linear differential equations', keywords: ['integrating factor', 'dy/dx', 'linear differential'] },
  { topicMatch: 'Maxima and minima', keywords: ['maxima', 'minima', 'local maximum', 'local minimum', 'critical point', 'monotonic'] },
  { topicMatch: 'Conic sections', keywords: ['parabola', 'ellipse', 'hyperbola', 'eccentricity', 'latus rectum', 'directrix', 'focus'] },
  { topicMatch: 'Adjoint and inverse', keywords: ['adjoint', 'adj(', 'inverse of', 'singular matrix', 'non-singular'] },
  { topicMatch: 'Consistency tests', keywords: ['consistent', 'inconsistent', 'infinite solutions', 'unique solution', 'cramer'] },
  { topicMatch: 'General term and middle term', keywords: ['general term', 'middle term', 'coefficient of x', 'binomial expansion', 'independent of x'] },
  { topicMatch: 'Relations between roots and coefficients', keywords: ['sum of roots', 'product of roots', 'alpha + beta', 'discriminant', 'common root'] },
  { topicMatch: 'Modulus and argument', keywords: ['arg(', 'argument', 'modulus', 'argand', 'locus in complex', '|z'] },
];

const STOP_WORDS = new Set([
  'and', 'of', 'the', 'in', 'a', 'an', 'to', 'for', 'with', 'on', 'by', 'as', 'from',
  'its', 'their', 'two', 'three', 'one', 'simple', 'applications', 'basic', 'concepts',
  'general', 'properties', 'using', 'between', 'effects', 'factors', 'nature', 'types',
]);

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/\$+/g, ' ')
    .replace(/\\[a-z]+/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCandidateUnitsForChapter(subject: string, chapter: string): SyllabusUnit[] {
  const subjLower = subject.toLowerCase();
  const mappedSubject = subjLower.includes('phys')
    ? 'Physics'
    : subjLower.includes('chem')
    ? 'Chemistry'
    : subjLower.includes('math')
    ? 'Mathematics'
    : null;

  const subjectObj = JEE_MAIN_PAPER1_SYLLABUS.find((s) => s.subject === mappedSubject);
  const unitPool = subjectObj ? subjectObj.units : JEE_MAIN_PAPER1_SYLLABUS.flatMap((s) => s.units);

  const unitNames = DB_CHAPTER_TO_SYLLABUS_UNITS[chapter];
  if (unitNames && unitNames.length > 0) {
    const matched = unitPool.filter((u) => unitNames.includes(u.name));
    if (matched.length > 0) return matched;
  }

  // Fuzzy match unit name by chapter tokens
  const chTokens = normalizeText(chapter).split(' ').filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  const scored = unitPool
    .map((u) => {
      const uNorm = normalizeText(u.name);
      let score = 0;
      for (const tok of chTokens) {
        if (uNorm.includes(tok)) score += 2;
      }
      return { u, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.length > 0 ? scored.slice(0, 2).map((x) => x.u) : unitPool.slice(0, 3);
}

/**
 * Returns all JEE Main 2027 syllabus topics relevant to a DB `subject` + `chapter`.
 */
export function getSyllabusTopicsForChapter(subject: string, chapter: string): string[] {
  const units = getCandidateUnitsForChapter(subject, chapter);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const u of units) {
    for (const t of u.topics) {
      if (!seen.has(t)) {
        seen.add(t);
        out.push(t);
      }
    }
  }
  return out;
}

/**
 * Pinpoints the exact syllabus topic(s) tested by a question using:
 *   1. Domain keyword overrides (e.g., "potentiometer", "null point", "Kirchhoff", "Aldol")
 *   2. Token overlap between question_text + solution and syllabus topics in that chapter's unit(s)
 */
export function matchQuestionToSyllabusTopic(params: {
  subject: string;
  chapter: string;
  questionText?: string | null;
  solutionText?: string | null;
}): { unitName: string; topic: string; confidence: number } {
  const { subject, chapter, questionText, solutionText } = params;
  const units = getCandidateUnitsForChapter(subject, chapter);
  const combinedNorm = normalizeText(`${questionText || ''} ${solutionText || ''}`);

  let bestUnit = units[0]?.name || chapter;
  let bestTopic = units[0]?.topics[0] || chapter;
  let bestScore = 0;

  for (const unit of units) {
    for (const topic of unit.topics) {
      let score = 0;
      const topicNorm = normalizeText(topic);

      // 1. Direct keyword overrides
      for (const ov of TOPIC_KEYWORD_OVERRIDES) {
        if (topic.toLowerCase().includes(ov.topicMatch.toLowerCase())) {
          for (const kw of ov.keywords) {
            if (combinedNorm.includes(kw)) {
              score += 12;
            }
          }
        }
      }

      // 2. Exact phrase match on meaningful sub-clauses (split by : , ;)
      const clauses = topicNorm.split(/[:,;]/).map((c) => c.trim()).filter((c) => c.length >= 5);
      for (const clause of clauses) {
        if (combinedNorm.includes(clause)) {
          score += 10;
        }
      }

      // 3. Token overlap
      const tokens = topicNorm
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
      for (const tok of tokens) {
        if (combinedNorm.includes(tok)) {
          score += tok.length >= 6 ? 4 : 2;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestUnit = unit.name;
        bestTopic = topic;
      }
    }
  }

  // Fallback label if text had no clear lexical signal (e.g. image-only question)
  if (bestScore === 0) {
    return {
      unitName: bestUnit,
      topic: `${chapter} · Core Concepts`,
      confidence: 0.25,
    };
  }

  return {
    unitName: bestUnit,
    topic: bestTopic,
    confidence: Math.min(0.98, 0.4 + bestScore * 0.04),
  };
}

/**
 * Normalizes a topic label into a short, readable pill/heading for UI cards
 * (while keeping full topic name for matching).
 */
export function shortTopicLabel(topic: string): string {
  const clean = topic.split(':')[0].split(';')[0].trim();
  if (clean.length <= 44) return clean;
  return clean.slice(0, 41).trimEnd() + '…';
}

/**
 * Returns search keywords for a syllabus topic so targeted practice can rank
 * matching PYQs even before embedding similarity is applied.
 */
export function getTopicSearchTerms(topic: string): string[] {
  const terms: string[] = [];
  for (const ov of TOPIC_KEYWORD_OVERRIDES) {
    if (topic.toLowerCase().includes(ov.topicMatch.toLowerCase())) {
      terms.push(...ov.keywords);
    }
  }
  const norm = normalizeText(topic)
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !STOP_WORDS.has(t));
  return Array.from(new Set([...terms, ...norm]));
}
