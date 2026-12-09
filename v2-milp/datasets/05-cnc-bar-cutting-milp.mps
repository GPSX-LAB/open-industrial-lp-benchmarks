NAME          CNC_BAR_MILP
ROWS
 N  OBJ_COST
 G  DEM_2100MM
 G  DEM_1650MM
 G  DEM_1150MM
 G  DEM_0750MM
COLUMNS
    M0001     'MARKER'                 'INTORG'
    P01         OBJ_COST             145   DEM_2100MM             2
    P01         DEM_1650MM             1
    P02         OBJ_COST             145   DEM_2100MM             2
    P02         DEM_1150MM             1
    P03         OBJ_COST             145   DEM_2100MM             2
    P03         DEM_0750MM             2
    P04         OBJ_COST             145   DEM_2100MM             1
    P04         DEM_1650MM             2
    P05         OBJ_COST             145   DEM_2100MM             1
    P05         DEM_1650MM             1   DEM_1150MM             1
    P05         DEM_0750MM             1
    P06         OBJ_COST             145   DEM_2100MM             1
    P06         DEM_1150MM             3
    P07         OBJ_COST             145   DEM_1650MM             3
    P07         DEM_0750MM             1
    P08         OBJ_COST             145   DEM_1650MM             2
    P08         DEM_1150MM             2
    P09         OBJ_COST             145   DEM_1650MM             1
    P09         DEM_1150MM             3   DEM_0750MM             1
    P10         OBJ_COST             145   DEM_1150MM             5
    P11         OBJ_COST             145   DEM_0750MM             8
    M0002     'MARKER'                 'INTEND'
RHS
    RHS1        DEM_2100MM            45   DEM_1650MM            60
    RHS1        DEM_1150MM            80   DEM_0750MM            95
BOUNDS
 LI BND1      P01         0
 UI BND1      P01         200
 LI BND1      P02         0
 UI BND1      P02         200
 LI BND1      P03         0
 UI BND1      P03         200
 LI BND1      P04         0
 UI BND1      P04         200
 LI BND1      P05         0
 UI BND1      P05         200
 LI BND1      P06         0
 UI BND1      P06         200
 LI BND1      P07         0
 UI BND1      P07         200
 LI BND1      P08         0
 UI BND1      P08         200
 LI BND1      P09         0
 UI BND1      P09         200
 LI BND1      P10         0
 UI BND1      P10         200
 LI BND1      P11         0
 UI BND1      P11         200
ENDATA
